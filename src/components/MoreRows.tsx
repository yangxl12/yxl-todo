import { useEffect, useRef } from 'react'
import { Button } from './Button'

export const ROWS_PER_PAGE = 60

/** Load ahead of scrolling. Keep a real button for keyboard navigation. */
export function MoreRows({ limit, total, onLimit }: {
  limit: number
  total: number
  onLimit: (limit: number) => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const next = Math.min(limit + ROWS_PER_PAGE, total)
  useEffect(() => {
    if (!button.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) onLimit(next)
    }, { rootMargin: '600px 0px' })
    observer.observe(button.current)
    return () => observer.disconnect()
  }, [limit, next, onLimit])

  if (limit >= total) return null
  return (
    <div className="load-more">
      <Button ref={button} variant="ghost" iconAfter="chevronDown" onClick={() => onLimit(next)}>
        再看 {next - limit} 条
      </Button>
    </div>
  )
}
