import { useRef, useState } from "react"
import { ChevronsLeftRight } from "lucide-react"

// Compare the room edges, where new furniture is least likely to cover landmarks.
// Measure in a fixed grid so the correction stays the same across screen sizes.
function verticalOffset(before: HTMLImageElement, after: HTMLImageElement) {
  const canvas = document.createElement("canvas")
  const width = canvas.width = 96
  const height = canvas.height = 384
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return 0
  const edges = (image: HTMLImageElement) => {
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(image, 0, 0, width, height)
    const pixels = ctx.getImageData(0, 0, width, height).data
    const gradient = new Int16Array(width * height)
    for (let i = 3 * width; i < gradient.length; i++) {
      gradient[i] = pixels[4 * i + 1] - pixels[4 * (i - 3 * width) + 1]
    }
    return gradient
  }
  const a = edges(before)
  const b = edges(after)
  function match(start: number) {
    let best = 0, score = 0, baseline = 0
    for (let shift = -16; shift <= 16; shift++) {
      let dot = 0, aa = 0, bb = 0
      for (let y = 17; y < height - 16; y++) {
        for (let x = start; x < start + 18; x++) {
          const left = a[y * width + x], right = b[(y + shift) * width + x]
          dot += left * right
          aa += left * left
          bb += right * right
        }
      }
      const correlation = dot / (Math.sqrt(aa * bb) || 1)
      if (!shift) baseline = correlation
      if (correlation > score) { best = shift; score = correlation }
    }
    return score > 0.25 && score > baseline + 0.06 ? best : 0
  }
  const left = match(0), right = match(width - 18)
  return left && right && Math.abs(left - right) <= 2 ? (left + right) / (2 * height) : 0
}

export function RoomComparison({
  before = "/images/vision-before.webp",
  after = "/images/vision-after.webp",
  name = "Cloud Sofa",
}: { before?: string; after?: string; name?: string }) {
  const [position, setPosition] = useState(36)
  const original = useRef<HTMLImageElement>(null)
  const preview = useRef<HTMLImageElement>(null)
  const [ratio, setRatio] = useState(1.5)
  const [offset, setOffset] = useState(0)
  const [sameFrame, setSameFrame] = useState(true)

  function align() {
    const a = original.current, b = preview.current
    if (!a?.naturalWidth || !b?.naturalWidth) return
    const aspect = a.naturalWidth / a.naturalHeight
    setRatio(aspect)
    const similar = Math.abs(b.naturalWidth / b.naturalHeight / aspect - 1) < 0.06
    setSameFrame(similar)
    setOffset(similar && before.startsWith("data:") ? verticalOffset(a, b) : 0)
  }

  // Crop to the shared area instead of exposing a gap at the top or bottom.
  const visible = 1 - Math.abs(offset)
  const frame = ratio / visible
  const imageStyle = (shift: number) => ({
    height: 100 / visible + "%", top: -100 * Math.max(0, shift) / visible + "%",
  })
  return (
    <div className="relative isolate mx-auto overflow-hidden rounded-3xl bg-muted select-none focus-within:ring-2 ring-terracotta ring-offset-4"
      style={{ aspectRatio: frame, width: `min(100%, ${65 * frame}svh)` }}>
      <img ref={original} onLoad={align} src={before} loading="lazy" alt="Room before placement"
        className="absolute left-0 w-full" style={imageStyle(-offset)} />
      <img ref={preview} onLoad={align} src={after} loading="lazy" alt={`Room with ${name}`} className="absolute left-0 w-full"
        style={{ ...imageStyle(offset), objectFit: sameFrame ? "fill" : "cover", clipPath: `inset(0 0 0 ${position}%)` }} />
      <div className="absolute inset-x-4 top-4 flex justify-between text-[10px] uppercase tracking-[.16em] text-white">
        <span className="bg-black/45 backdrop-blur-sm px-3 py-1.5 rounded-full">Before</span>
        <span className="bg-black/45 backdrop-blur-sm px-3 py-1.5 rounded-full">After</span>
      </div>
      <div className="absolute inset-y-0 w-0.5 bg-white -translate-x-1/2" style={{ left: position + '%' }}>
        <span className="absolute top-1/2 left-1/2 -translate-1/2 rounded-full bg-cream shadow-lg p-2.5">
          <ChevronsLeftRight className="size-5" />
        </span>
      </div>
      <input type="range" aria-label="Compare original room and preview" min={0} max={100} value={position}
        aria-valuetext={`${position}% original room`} onChange={event => setPosition(+event.target.value)}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0 touch-pan-y" />
    </div>
  )
}
