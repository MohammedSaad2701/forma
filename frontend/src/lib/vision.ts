import { useState } from 'react'
import { api } from './store'

// This hook stays mounted in StoreLayout while the customer browses other pieces.
export function useRoomPreview() {
  const [photo, setPhoto] = useState('')
  const [prompt, setPrompt] = useState('')
  const [results, setResults] = useState<Record<string, string>>({})
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('cloud-sofa')

  function replacePhoto(image: string) {
    setPhoto(image)
    setPrompt('')
    setResults({})
    setError('')
  }

  function saveResult(productId: string, image: string) {
    setResults(current => ({
      ...Object.fromEntries(Object.entries(current).slice(-3)), [productId]: image,
    }))
    setError('')
  }

  async function generate(productId: string) {
    if (!photo || pending) return
    setPending(productId)
    setError('')
    try {
      const { id } = await api<{ id: string }>('vision', { productId, photo, prompt: prompt.trim() })
      const deadline = Date.now() + 210_000
      do {
        await new Promise(resolve => setTimeout(resolve, 2500))
        const result = await api<{ status: string; image?: string }>('vision/' + id)
        if (result.image) {
          saveResult(productId, result.image)
          return
        }
      } while (Date.now() < deadline)
      setError('Preview timed out. Please try again.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not generate this preview.')
    } finally {
      setPending('')
    }
  }

  return { photo, replacePhoto, prompt, setPrompt, pending, results, saveResult, generate, error, setError, selected, setSelected }
}
