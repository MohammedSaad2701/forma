import { ArrowDown } from "lucide-react"
import { Link } from "react-router-dom"
import { FeaturedProducts } from "@/components/featured-products"
import { CollectionsCarousel } from "@/components/collections-carousel"
import { MaterialShowcase } from "@/components/material-showcase"
import { NewsletterSection } from "@/components/newsletter-section"
import { RoomComparison } from "@/components/room-comparison"
import { useStore } from "@/lib/store"

export default function Home() {
  const { visionProvider } = useStore()
  return (
    <>
      <section className="relative isolate flex min-h-dvh items-end bg-charcoal text-cream">
        <picture className="absolute inset-0 -z-20">
          <source media="(orientation: portrait)" srcSet="/images/hero-portrait.jpg" />
          <img src="/images/hero-living-room.jpg" alt="" fetchPriority="high"
            className="size-full object-cover object-[60%_55%] portrait:object-center" />
        </picture>
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/70 via-transparent to-black/45" />
        <div className="mx-auto w-full max-w-7xl px-6 pt-20 pb-12 sm:pb-16 lg:px-8 lg:pb-28">
          <p className="mb-5 text-xs uppercase tracking-[0.3em]">DESIGNED IN INDIA</p>
          <h1 className="font-serif text-5xl leading-[1.05] sm:text-7xl lg:text-8xl">
            Furniture for<br /><em>modern living</em>
          </h1>
          <a href="#products" className="mt-6 sm:mt-9 inline-flex items-center gap-4 rounded-full bg-cream px-7 py-4 text-sm text-charcoal hover:bg-white">
            Explore the collection <ArrowDown size={16} />
          </a>
        </div>
      </section>
      <FeaturedProducts />
      <section className="bg-cream text-charcoal">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-[3fr_2fr] items-center gap-10 lg:gap-20 px-6 lg:px-8 py-16 lg:py-24">
          <RoomComparison />
          <div>
            <p className="text-xs tracking-[.28em] uppercase">Forma Vision</p>
            <h2 className="font-serif text-4xl lg:text-6xl mt-5">Your space, <em>reimagined.</em></h2>
            <p className="my-6 leading-relaxed text-charcoal/75">
              Slide to see the Cloud Sofa in this sample room.
              {visionProvider === "cloudflare" && " Try your favourite piece in a photo of your own space."}
            </p>
            <Link to="/vision" className="inline-flex items-center gap-3 rounded-full bg-charcoal text-cream px-6 py-3 text-sm">
              Try Forma Vision <ArrowDown className="size-4 -rotate-90" />
            </Link>
          </div>
        </div>
      </section>
      <CollectionsCarousel />
      <MaterialShowcase />
      <NewsletterSection />
    </>
  )
}
