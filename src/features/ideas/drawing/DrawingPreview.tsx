import { memo, useEffect, useRef } from 'react'
import type { DrawingStroke } from '../../../lib/types'
import { fit } from './geometry'
import { clearLayer, paintStroke, setView } from './paint'

export const DrawingPreview = memo(function DrawingPreview({ drawing }: { drawing: DrawingStroke[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      const ctx = canvas.getContext('2d')!
      clearLayer(ctx)
      setView(ctx, fit(drawing, canvas.width, canvas.height, 2), 1)
      for (const stroke of drawing) paintStroke(ctx, stroke)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [drawing])

  return <canvas className="drawing-preview" ref={ref} width={540} height={340} role="img" aria-label="画作预览" />
})
