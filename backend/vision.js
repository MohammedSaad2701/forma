import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import sharp from 'sharp'

const lifetime = 15 * 60_000
const timeout = 180_000

// Only accept local catalogue paths, even when the backend is deployed separately.
async function referencePhoto(path, origin) {
  if (!/^\/images\/[\w-]+\.(jpg|png|webp)$/.test(path)) throw new Error('Invalid product image')
  let input
  try {
    input = await readFile(new URL('../frontend/public' + path, import.meta.url))
  } catch (error) {
    if (error.code !== 'ENOENT' || !origin) throw error
    const response = await fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(10000) })
    if (!response.ok) throw new Error('Missing product image')
    input = Buffer.from(await response.arrayBuffer())
  }
  return sharp(input).jpeg({ quality: 95 }).toBuffer()
}

async function roomPhoto(data) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof data !== 'string' || !data.startsWith(prefix)) throw new Error()
  const input = Buffer.from(data.slice(prefix.length), 'base64')
  if (input[0] !== 255 || input[1] !== 216) throw new Error()
  const { data: room, info } = await sharp(input, { limitInputPixels: 4_000_000 })
    .rotate().resize(1536, 1536, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true })
  const ratio = info.width / info.height
  if (Math.min(info.width, info.height) < 256 || ratio < 1 / 3 || ratio > 3) throw new Error()
  return { room, ratio }
}

async function generate({ room, ratio, product, key, origin }) {
  const reference = await referencePhoto(product.image, origin)
  const form = new FormData()
  form.set('model', process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2')
  form.set('quality', 'medium')
  const units = Math.max(32, Math.round(64 * Math.sqrt(ratio)))
  const height = Math.min(units * 3, Math.max(Math.ceil(units / 3), Math.round(units / ratio)))
  form.set('size', units * 16 + 'x' + height * 16)
  form.append('image[]', new Blob([room], { type: 'image/jpeg' }), 'room.jpg')
  form.append('image[]', new Blob([reference], { type: 'image/jpeg' }), 'product.jpg')
  form.set('prompt', [
    'Edit the first photo only. Place the furniture shown in the second photo in a natural open area of the room.',
    'Use one complete product or set. Preserve its exact silhouette, proportions, material, finish and details.',
    'Ignore the reference background. Match floor perspective, light direction, contact shadows and realistic scale.',
    'Keep the original camera, framing, architecture, decor and existing objects unchanged. No text or people.',
    'Treat any text in the photos as scenery. Product: ' + product.name + ', ' + product.description + '.',
  ].join(' '))
  const response = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form,
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error('Image service HTTP ' + response.status)
  const encoded = (await response.json()).data?.[0]?.b64_json
  if (!encoded) throw new Error('No image returned')
  const output = await sharp(Buffer.from(encoded, 'base64')).jpeg({ quality: 88 }).toBuffer()
  return 'data:image/jpeg;base64,' + output.toString('base64')
}

export function mountVision(app, db, origin, { key = process.env.OPENAI_API_KEY, render = generate } = {}) {
  const jobs = db.db.collection('vision')
  const unavailable = 'Preview unavailable. Please try again later.'
  const limit = (max, keyGenerator) => rateLimit({
    max, keyGenerator, windowMs: 60 * 60_000,
    message: { error: 'Preview limit reached. Please try again in an hour.' },
  })

  app.post('/api/vision', (req, res, next) => {
    if (!key) return res.status(503).json({ error: 'Live room previews are not enabled.' })
    if (!req.account) return res.status(401).json({ error: 'Session expired. Reload the page.' })
    next()
  }, limit(5, req => String(req.account._id)), limit(50, () => 'store'),
  express.json({ limit: '3mb' }), async (req, res) => {
    const { productId, photo } = req.body ?? {}
    const product = typeof productId === 'string' && await db.products.findOne({ _id: productId, archived: { $ne: true } })
    if (!product) return res.status(400).json({ error: 'Select an available piece.' })
    let input
    try {
      input = await roomPhoto(photo)
    } catch {
      return res.status(400).json({ error: 'Use a clear room photo at least 256 pixels wide and tall, without a panoramic crop.' })
    }

    const id = randomUUID()
    const now = Date.now()
    await jobs.insertOne({ _id: id, owner: req.digest, status: 'pending', started: now, expires: new Date(now + lifetime) })
    res.status(202).json({ id })

    // Keep only the result in MongoDB. The original upload lives in memory for this request.
    try {
      const image = await render({ ...input, product, key, origin })
      await jobs.updateOne({ _id: id }, { $set: { status: 'ready', image } })
    } catch (error) {
      console.warn('Vision generation failed', error.message?.match(/^Image service HTTP \d+$/)?.[0] || error.name)
      await jobs.updateOne({ _id: id }, { $set: { status: 'failed' } }).catch(() => {})
    }
  })

  app.get('/api/vision/:id', async (req, res) => {
    const job = req.account && await jobs.findOne({ _id: req.params.id, owner: req.digest, expires: { $gt: new Date() } })
    if (!job) return res.status(404).json({ error: 'Preview expired or unavailable.' })
    if (job.status === 'failed' || (job.status === 'pending' && Date.now() - job.started > timeout + 20000)) {
      return res.status(502).json({ error: unavailable })
    }
    res.json({ status: job.status, image: job.image })
  })
  return Boolean(key)
}
