import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Product } from './products-data'

interface Snapshot {
  user: { email: string } | null
  items: (Product & { quantity: number })[]
  favorites: Product[]
}

type Store = Snapshot & { products: Product[]; visionProvider?: 'cloudflare' | null }
type Action = 'add' | 'quantity' | 'toggle' | 'unfavorite'
type Edit = { action: Action; id: string; quantity?: number }
type Context = Store & {
  savingCart: boolean
  change: (action: Action, id: string, quantity?: number) => void
  authenticate: (mode: 'login' | 'signup', email: string, password: string) => Promise<void>
}

export async function api<T>(path: string, body?: object): Promise<T> {
  // Allow the Render service to wake up on the initial catalog request.
  const timeout = AbortSignal.timeout(path === 'store' ? 90000 : 15000)
  let response: Response
  try {
    response = await fetch('/api/' + path, {
      ...(body ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      } : {}),
      signal: timeout,
    })
  } catch (error) {
    if (timeout.aborted) {
      throw new Error('Store request timed out. Check that the API and database are running.')
    }
    throw error
  }
  const data = await response.json().catch(() => null)
  if (timeout.aborted) {
    throw new Error('Store request timed out. Check that the API and database are running.')
  }
  if (!response.ok || !data) throw new Error(data?.error || 'Store unavailable. Please try again.')
  return data
}

const StoreContext = createContext<Context | null>(null)

// Replay outstanding clicks over the latest confirmed snapshot.
function preview(store: Store, { action, id, quantity }: Edit): Store {
  const product = store.products.find(item => item.id === id)
  if (!product) return store
  if (action === 'toggle' || action === 'unfavorite') {
    const favorites = store.favorites.filter(item => item.id !== id)
    if (action === 'toggle' && favorites.length === store.favorites.length) favorites.push(product)
    return { ...store, favorites }
  }
  const items = [...store.items]
  const index = items.findIndex(item => item.id === id)
  const count = action === 'add' ? Math.min(999, (items[index]?.quantity ?? 0) + 1) : quantity
  if (count) items[index < 0 ? items.length : index] = { ...product, quantity: count }
  else if (index >= 0) items.splice(index, 1)
  return { ...store, items }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store>()
  const [error, setError] = useState('')
  const pending = useRef(Promise.resolve())
  const queue = useRef<Edit[]>([])
  const [edits, setEdits] = useState<Edit[]>([])

  useEffect(() => {
    api<Store>('store').then(setStore).catch(err => setError(err.message))
  }, [])

  if (!store) return (
    <main className="grid min-h-dvh place-content-center gap-4 text-center">
      {error || 'Loading FORMA…'}
      {error && <button className="underline" onClick={() => location.reload()}>Try again</button>}
    </main>
  )

  function apply(snapshot: Snapshot) {
    setStore(current => current && { ...current, ...snapshot })
  }

  async function saveChanges() {
    while (queue.current.length) {
      try {
        apply(await api<Snapshot>('selection', queue.current[0]))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save changes.')
      } finally {
        queue.current.shift()
        setEdits([...queue.current])
      }
    }
  }

  function change(action: Action, id: string, quantity?: number) {
    const changes = queue.current
    const last = changes.at(-1)
    // Only the final quantity matters for consecutive unsent edits.
    if (changes.length > 1 && action === 'quantity' && last?.action === action && last.id === id) {
      changes.pop()
    }
    changes.push({ action, id, quantity })
    setEdits([...changes])
    if (changes.length === 1) {
      setError('')
      pending.current = saveChanges()
    }
  }

  async function authenticate(mode: 'login' | 'signup', email: string, password: string) {
    await pending.current
    apply(await api<Snapshot>(mode, { email, password }))
  }

  const visible = edits.reduce(preview, store)
  const savingCart = edits.some(edit => edit.action === 'add' || edit.action === 'quantity')
  return (
    <StoreContext.Provider value={{ ...visible, savingCart, change, authenticate }}>
      {children}
      {error && <div role="alert" className="fixed bottom-5 left-5 z-[100] bg-charcoal text-white rounded-xl p-4">
        {error} <button className="underline" onClick={() => location.reload()}>Reload</button>
      </div>}
    </StoreContext.Provider>
  )
}

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('Missing StoreProvider')
  return store
}
