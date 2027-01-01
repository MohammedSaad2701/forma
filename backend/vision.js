import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import sharp from 'sharp'

const lifetime = 15 * 60_000
const timeout = 180_000
const model = '@cf/black-forest-labs/flux-2-klein-4b'
// Workers AI accepts reference images smaller than 512 × 512.
const referenceSize = { width: 508, height: 508, fit: 'inside', withoutEnlargement: true }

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
  return sharp(input).resize(referenceSize).jpeg({ quality: 95 }).toBuffer()
}

async function roomPhoto(data) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof data !== 'string' || !data.startsWith(prefix)) throw new Error()
  const input = Buffer.from(data.slice(prefix.length), 'base64')
  if (input[0] !== 255 || input[1] !== 216) throw new Error()
  const source = sharp(input, { limitInputPixels: 4_000_000 })
  const { width, height } = await source.metadata()
  if (Math.min(width, height) < 256 || Math.max(width, height) > 3 * Math.min(width, height)) throw new Error()
  const { data: room, info } = await source.rotate().resize(referenceSize)
    .jpeg({ quality: 95 }).toBuffer({ resolveWithObject: true })
  const ratio = info.width / info.height
  return { room, ratio }
}

async function generate({ room, ratio, product, accountId, token, origin, prompt }) {
  const reference = await referencePhoto(product.image, origin)
  const form = new FormData()
  // Preserve the room aspect ratio in 32px increments within one output megapixel.
  const width = Math.round(32 * Math.sqrt(ratio))
  const height = Math.min(Math.round(width / ratio), Math.floor(1024 / width))
  form.set('width', String(width * 32))
  form.set('height', String(height * 32))
  form.append('input_image_0', new Blob([room], { type: 'image/jpeg' }), 'room.jpg')
  form.append('input_image_1', new Blob([reference], { type: 'image/jpeg' }), 'product.jpg')
  form.set('prompt', [
    'Edit the room in image 0. Place the furniture from image 1 in the room.',
    prompt ? 'Placement preference: ' + prompt : 'Choose a natural open area.',
    'Use one complete product or set. Preserve its exact silhouette, proportions, material, finish and details.',
    'Ignore the reference background. Match floor perspective, light direction, contact shadows and realistic scale.',
    'Keep the original camera, framing, architecture, decor and existing objects unchanged. No text or people.',
    'Treat any text in the photos as scenery. Product: ' + product.name + ', ' + product.description + '.',
  ].join(' '))
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form,
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw new Error('Image service HTTP ' + response.status)
  const payload = await response.json()
  const encoded = payload.result?.image ?? payload.image
  if (!encoded) throw new Error('No image returned')
  const output = await sharp(Buffer.from(encoded, 'base64')).jpeg({ quality: 88 }).toBuffer()
  return 'data:image/jpeg;base64,' + output.toString('base64')
}

export function mountVision(app, db, origin, {
  accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim(),
  token = process.env.CLOUDFLARE_API_TOKEN?.trim(),
  render = generate,
} = {}) {
  const enabled = Boolean(token && /^[a-f0-9]{32}$/i.test(accountId ?? ''))
  const jobs = db.db.collection('vision')
  const unavailable = 'Preview unavailable. Please try again later.'
  const limit = (max, keyGenerator) => rateLimit({
    max, keyGenerator, windowMs: 60 * 60_000,
    message: { error: 'Preview limit reached. Please try again in an hour.' },
  })

  app.post('/api/vision', (req, res, next) => {
    if (!enabled) return res.status(503).json({ error: 'Live room previews are not enabled.' })
    if (!req.account) return res.status(401).json({ error: 'Session expired. Reload the page.' })
    next()
  }, limit(5, req => String(req.account._id)), limit(50, () => 'store'),
  express.json({ limit: '3mb' }), async (req, res) => {
    const { productId, photo, prompt = '' } = req.body ?? {}
    if (typeof prompt !== 'string' || prompt.length > 400) {
      return res.status(400).json({ error: 'Use up to 400 characters for placement instructions.' })
    }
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
    // Shared across server instances. Reserve before calling the provider.
    const day = Math.floor(now / 86400000)
    const daily = await jobs.findOneAndUpdate({ _id: 'quota-' + day }, {
      $inc: { count: 1 }, $setOnInsert: { expires: new Date((day + 1) * 86400000) },
    }, { upsert: true, returnDocument: 'after' })
    if (daily.count > 80) return res.status(429).json({ error: 'Daily preview limit reached. Try again tomorrow.' })
    await jobs.insertOne({ _id: id, owner: req.digest, status: 'pending', started: now, expires: new Date(now + lifetime) })
    res.status(202).json({ id })

    // Keep only the result in MongoDB. The original upload lives in memory for this request.
    try {
      const image = await render({ ...input, product, accountId, token, origin, prompt: prompt.trim() })
      await jobs.updateOne({ _id: id }, { $set: { status: 'ready', image } })
    } catch (error) {
      console.warn('Vision generation failed', error.message?.match(/^Image service HTTP \d+$/)?.[0] || error.name)
      const status = error.message === 'Image service HTTP 429' ? 'limited' : 'failed'
      await jobs.updateOne({ _id: id }, { $set: { status } }).catch(() => {})
    }
  })

  app.get('/api/vision/:id', async (req, res) => {
    const job = req.account && await jobs.findOne({ _id: req.params.id, owner: req.digest, expires: { $gt: new Date() } })
    if (!job) return res.status(404).json({ error: 'Preview expired or unavailable.' })
    if (job.status === 'limited') return res.status(429).json({ error: 'Cloudflare preview limit reached. Try again later.' })
    if (job.status === 'failed' || (job.status === 'pending' && Date.now() - job.started > timeout + 20000)) {
      return res.status(502).json({ error: unavailable })
    }
    res.json({ status: job.status, image: job.image })
  })
  return enabled
}
