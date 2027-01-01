import { useState } from "react"
import { ChevronsLeftRight } from "lucide-react"

export function RoomComparison({
  before = "/images/vision-before.webp",
  after = "/images/vision-after.webp",
  name = "Cloud Sofa",
}: { before?: string; after?: string; name?: string }) {
  const [position, setPosition] = useState(36)
  return (
    <div className="relative isolate overflow-hidden rounded-3xl bg-muted select-none focus-within:ring-2 ring-terracotta ring-offset-4">
      <img src={before} loading="lazy" alt="Room before placement" className="w-full max-h-[65dvh] object-contain" />
      <img src={after} loading="lazy" alt={`Room with ${name}`} className="absolute inset-0 size-full object-contain"
        style={{ clipPath: `inset(0 0 0 ${position}%)` }} />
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
