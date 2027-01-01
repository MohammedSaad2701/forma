import { Outlet } from "react-router-dom"
import { Navigation } from "@/components/navigation"
import { CartDrawer } from "@/components/cart-drawer"
import { CartProvider } from "@/lib/cart-context"
import { FavoritesProvider } from "@/lib/favorites-context"
import { FavoritesDrawer } from "@/components/favorites-drawer"
import { Footer } from "@/components/footer"
import { useRoomPreview } from "@/lib/vision"

export default function StoreLayout() {
  const vision = useRoomPreview()
  return (
    <CartProvider>
      <FavoritesProvider>
        <Navigation />
        <CartDrawer />
        <FavoritesDrawer />
        <main><Outlet context={vision} /></main>
        <Footer />
      </FavoritesProvider>
    </CartProvider>
  )
}
