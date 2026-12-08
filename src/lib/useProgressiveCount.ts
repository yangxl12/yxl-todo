import { startTransition, useEffect, useState } from 'react'

/** Commit long lists in small batches while input and scrolling stay responsive. */
export function useProgressiveCount(total: number, batchSize: number, immediate: boolean) {
  const [count, setCount] = useState(() => immediate ? total : Math.min(total, batchSize))
  const shown = immediate ? total : Math.min(total, Math.max(count, batchSize))

  useEffect(() => {
    if (count > total || immediate) {
      if (count !== total) setCount(total)
      return
    }
    if (shown === total) return
    const frame = window.requestAnimationFrame(() => {
      startTransition(() => setCount(Math.min(total, shown + batchSize)))
    })
    return () => window.cancelAnimationFrame(frame)
  }, [batchSize, count, immediate, shown, total])

  return shown
}
