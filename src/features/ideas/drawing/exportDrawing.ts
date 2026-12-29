import type { DrawingStroke } from '../../../lib/types'
import { extent, fit } from './geometry'
import { paintStroke, PAPER, setView } from './paint'

export function exportDrawing(strokes: DrawingStroke[]) {
  if (!strokes.length) return
  const { left, top, right, bottom } = extent(strokes)
  const canvas = document.createElement('canvas')
  const scale = Math.min(3, 2560 / Math.max(right - left, bottom - top))
  canvas.width = Math.ceil((right - left) * scale) + 96
  canvas.height = Math.ceil((bottom - top) * scale) + 96
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  setView(ctx, fit(strokes, canvas.width, canvas.height, scale), 1)
  for (const stroke of strokes) paintStroke(ctx, stroke)
  canvas.toBlob(blob => {
    if (!blob) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = '手绘念头.png'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  })
}
