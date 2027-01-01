import { useEffect, useRef, useState } from 'react'
import { useOutletContext, useSearchParams } from 'react-router-dom'
import { Camera, Check, ChevronRight, ImagePlus, LoaderCircle, Search, ShoppingBag, Sparkles, X } from 'lucide-react'
import { RoomComparison } from '@/components/room-comparison'
import { useCart } from '@/lib/cart-context'
import { useStore } from '@/lib/store'
import type { Product } from '@/lib/products-data'
import type { useRoomPreview } from '@/lib/vision'

const price = (product: Product) => '₹' + product.price.toLocaleString('en-IN')
const primary = 'flex w-full items-center justify-center gap-2 rounded-full bg-charcoal text-cream py-3.5 px-4 text-sm font-medium hover:bg-charcoal/90 disabled:opacity-50'
const secondary = 'flex w-full items-center justify-center gap-2 rounded-full border border-charcoal/25 text-sm py-3 px-4 hover:bg-cream disabled:opacity-50'

async function preparePhoto(file: File) {
  if (file.size > 15 * 1024 * 1024) throw new Error('Choose a photo smaller than 15 MB.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Could not read this photo. Try another one.') })
  try {
    const { width, height } = bitmap
    if (Math.min(width, height) < 256 || Math.max(width, height) / Math.min(width, height) > 3) {
      throw new Error('Use a photo at least 256 pixels on each side, without a panoramic crop.')
    }
    const scale = Math.min(1, 1536 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Your browser could not prepare this photo.')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.86)
  } finally {
    bitmap.close()
  }
}

function PiecePicker({ product, choose }: { product: Product; choose: (id: string) => void }) {
  const { products } = useStore()
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const matches = products.filter(item =>
    [item.name, item.category, item.material, item.colors[0]?.name].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <button className="flex w-full items-center gap-4 text-left group" onClick={() => dialog.current?.showModal()}>
        <img src={product.image} alt="" className="size-20 rounded-xl object-cover" />
        <span className="flex-1">
          <span className="block font-medium">{product.name}</span>
          <span className="block text-xs text-charcoal/65 my-1">{product.description}</span>
          <span className="text-sm">{price(product)}</span>
        </span>
        <span className="text-xs flex items-center group-hover:underline">Change <ChevronRight className="size-4" /></span>
      </button>
      <dialog ref={dialog} aria-label="Choose furniture" className="m-auto w-[92vw] max-w-2xl bg-background text-charcoal rounded-3xl backdrop:bg-black/50 p-5 sm:p-7">
        <div className="flex justify-between items-center">
          <h2 className="font-serif text-2xl">Choose a piece</h2>
          <button aria-label="Close picker" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <label className="flex gap-3 items-center rounded-full border border-charcoal/20 px-4 py-3 my-5">
          <Search className="size-4" />
          <input value={query} onChange={e => setQuery(e.target.value)} className="w-full outline-none text-sm"
            aria-label="Search furniture" placeholder="Search by name, category, material or colour" />
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 max-h-[55dvh] overflow-y-auto">
          {matches.map(item => (
            <button key={item.id} aria-pressed={item.id === product.id} className="text-left text-sm relative self-start"
              onClick={() => { choose(item.id); dialog.current?.close(); setQuery('') }}>
              <img src={item.image} loading="lazy" alt="" className="w-full aspect-square rounded-xl object-cover mb-2" />
              {item.id === product.id && <Check className="absolute right-2 top-2 size-6 bg-cream rounded-full p-1" />}
              {item.name}<span className="block text-xs text-charcoal/70 mt-1">{price(item)}</span>
            </button>
          ))}
          {!matches.length && <p className="col-span-full py-6 text-center">No pieces found. Try a different search.</p>}
        </div>
      </dialog>
    </>
  )
}

export default function Vision() {
  const { products, visionProvider } = useStore()
  const visionEnabled = visionProvider === 'cloudflare'
  const { addItem } = useCart()
  const room = useOutletContext<ReturnType<typeof useRoomPreview>>()
  const [params, setParams] = useSearchParams()
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const imported = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const product = products.find(p => p.id === (params.get('product') || room.selected)) ?? products[0]
  const id = product?.id
  const select = room.setSelected
  useEffect(() => { if (id) select(id) }, [id, select])
  if (!product) return <p className="pt-36 text-center">There are no pieces available to preview.</p>
  const result = room.results[product.id]
  const busy = reading || Boolean(room.pending)
  const pendingPiece = products.find(item => item.id === room.pending)
  const example = !room.photo && id === 'cloud-sofa'
  const instructions = [
    'Edit the first photo of my room. Add the furniture from the second photo, without its background.',
    product.name + ' · ' + product.description + '.',
    room.prompt.trim() || 'Choose an open area with space to walk around it.',
    'Preserve the furniture design, colour and material. Match the perspective, scale, light and shadows.',
    'Keep the room, camera angle, framing and other furnishings unchanged.',
  ].join(' ')

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(instructions)
      setCopied(instructions)
    } catch {
      setManualCopy(true)
    }
  }

  async function upload(element: HTMLInputElement) {
    const file = element.files?.[0]
    element.value = ''
    if (!file || busy) return
    setReading(true)
    try {
      const image = await preparePhoto(file)
      if (element === imported.current) room.saveResult(product.id, image)
      else room.replacePhoto(image)
    } catch (error) {
      room.setError(error instanceof Error ? error.message : 'Choose another photo.')
    } finally {
      setReading(false)
    }
  }

  return (
    <section className="mx-auto max-w-7xl px-5 sm:px-8 pt-24 lg:pt-32 pb-20 text-charcoal">
      <header className="mb-8 lg:mb-11">
        <p className="flex items-center gap-2 uppercase text-xs tracking-[.28em]"><Sparkles className="size-4" /> Forma Vision</p>
        <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl mt-4">See it in <em>your space.</em></h1>
      </header>
      <div className="grid lg:grid-cols-[1.65fr_1fr] items-start gap-7 lg:gap-12">
        <div className="min-w-0">
          <div className="relative">
            {example ? <RoomComparison /> : result ? (
              <RoomComparison key={result.slice(-48)} before={room.photo} after={result} name={product.name} />
            ) : room.photo ? (
              <img src={room.photo} className="rounded-3xl w-full max-h-[65dvh] object-contain bg-muted" alt="Your original room" />
            ) : (
              <div className="relative overflow-hidden rounded-3xl bg-muted aspect-[3/2]">
                <img src="/images/vision-before.webp" alt="Example of a room with clear floor space" className="size-full object-cover" />
                <button disabled={busy} onClick={() => input.current?.click()}
                  className="absolute inset-0 m-auto w-fit h-fit flex gap-2 items-center rounded-full bg-cream px-5 py-3 text-sm shadow-md">
                  <ImagePlus className="size-4" /> Add a room photo
                </button>
              </div>
            )}
            {busy && <div role="status" className="absolute inset-0 bg-black/45 rounded-3xl text-white flex flex-col justify-center items-center gap-3 text-center px-5">
              <LoaderCircle className="animate-spin" />
              <p>{reading ? 'Preparing your photo…' : `Placing ${pendingPiece?.name ?? 'your piece'}…`}</p>
              {!reading && <p className="text-sm">You can browse the shop and return to Vision in this tab.</p>}
            </div>}
          </div>
          <p className="mt-3 text-xs text-charcoal/70">
            {example ? 'Sample room · Drag the slider to reveal the Cloud Sofa.' :
              result ? 'AI preview · Drag to compare. Check measurements before ordering.' :
              room.photo ? 'Your photo · Choose a piece to place in this room.' : 'Sample room · Photograph the floor and walls in natural light.'}
          </p>
        </div>
        <div className="space-y-6">
          <div className="space-y-4">
            <h2 className="font-serif text-2xl">Your piece</h2>
            <PiecePicker product={product} choose={product => setParams({ product })} />
          </div>
          <div className="border-y border-charcoal/15 py-6 space-y-4">
            <h2 className="font-serif text-2xl">Your room</h2>
            {!visionEnabled && !room.photo && (
              <div className="rounded-xl bg-cream p-4 text-sm leading-relaxed">
                Manual mode · Add a room photo to prepare a prompt for your image editor, then import its result to compare.
                {!example && <button className="block underline underline-offset-4 mt-2" disabled={busy}
                  onClick={() => { room.replacePhoto(''); setParams({ product: 'cloud-sofa' }) }}>Try the Cloud Sofa example</button>}
              </div>
            )}
            <input type="file" ref={input} hidden accept="image/jpeg,image/png,image/webp" onChange={e => upload(e.currentTarget)} />
            <input type="file" ref={camera} hidden accept="image/*" capture="environment" onChange={e => upload(e.currentTarget)} />
            {room.photo ? (
              <div className="flex gap-3 items-center">
                <button className={secondary} disabled={busy} onClick={() => input.current?.click()}>Change photo</button>
                <button className={secondary} disabled={busy} onClick={() => room.replacePhoto('')}>Remove photo</button>
              </div>
            ) : (
              <>
                <button className={primary} disabled={busy} onClick={() => input.current?.click()}>
                  <ImagePlus className="size-4" /> Upload room photo
                </button>
                <button className={secondary + ' sm:hidden'} disabled={busy} onClick={() => camera.current?.click()}>
                  <Camera className="size-4" /> Take a photo
                </button>
                <p className="text-xs text-charcoal/70">JPEG, PNG or WebP · Up to 15 MB</p>
              </>
            )}
            {room.photo && (
              <label className="block text-sm font-medium">
                Placement prompt <span className="font-normal text-charcoal/60">(optional)</span>
                <textarea className="mt-2 block w-full rounded-xl border border-charcoal/20 bg-white p-3 font-normal focus:outline-terracotta"
                  rows={3} maxLength={400} disabled={busy} value={room.prompt}
                  onChange={event => room.setPrompt(event.target.value)}
                  placeholder="Place it against the left wall, facing the window. Leave the doorway clear." />
              </label>
            )}
            {visionEnabled && room.photo && (
              <>
                <p className="text-xs leading-relaxed text-charcoal/75">Generating sends the photo and prompt to Cloudflare Workers AI. Forma keeps the result on its server for about 15 minutes. Avoid people and personal details.</p>
                <button disabled={busy} onClick={() => room.generate(product.id)} className={primary}>
                  <Sparkles className="size-4" /> {room.pending ? 'Generating…' : result ? 'Generate again' : 'Generate preview'}
                </button>
              </>
            )}
            {room.photo && (!visionEnabled || room.error) && (
              <div className="space-y-3 rounded-xl bg-cream p-4 text-sm">
                <h3 className="font-medium">Use your own image editor</h3>
                <p>Attach your room photo first, then the furniture photo. Paste the prompt and bring the edited photo back here.</p>
                <a className="block underline underline-offset-4" href={product.image} download>Download furniture photo</a>
                <button className={primary} onClick={copyPrompt}>{copied === instructions ? 'Prompt copied' : 'Copy prompt'}</button>
                {manualCopy && <textarea aria-label="Copy these instructions" className="w-full rounded-xl bg-white p-3" readOnly
                  rows={5} value={instructions} onFocus={event => event.target.select()} />}
                <input type="file" hidden ref={imported} accept="image/jpeg,image/png,image/webp" onChange={e => upload(e.currentTarget)} />
                <button className={secondary} disabled={busy} onClick={() => imported.current?.click()}>Import edited photo</button>
                <p className="text-xs">Forma keeps both photos in this tab during manual comparison.</p>
              </div>
            )}
            {room.error && <p role="alert" className="text-sm text-red-800">{room.error}</p>}
          </div>
          <button className={result ? primary : secondary} onClick={() => addItem(product)}>
            <ShoppingBag className="size-4" /> Add to cart · {price(product)}
          </button>
        </div>
      </div>
    </section>
  )
}
