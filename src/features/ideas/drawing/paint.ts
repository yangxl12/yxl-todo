import type { DrawingStroke } from '../../../lib/types'
import { selectionBox, type Box, type View } from './geometry'

export const PAPER = '#fafafa'
const BLUE = '#4285ed'

export function setView(ctx: CanvasRenderingContext2D, view: View, ratio: number) {
  const scale = view.scale * ratio
  ctx.setTransform(scale, 0, 0, scale, view.x * ratio, view.y * ratio)
}

export function clearLayer(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.resetTransform()
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

// Each curve ends midway between samples, so the next batch can continue it
// without redrawing earlier segments. Only the pen varies with pressure.
export function paintStroke(ctx: CanvasRenderingContext2D, stroke: DrawingStroke, from = 0, live = false) {
  const { tool, color, width, points: p } = stroke
  const marker = tool === 'highlighter'
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.globalAlpha = marker && !live ? .26 : 1
  ctx.lineCap = marker ? 'square' : 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = width
  if (p.length === 3) {
    if (marker) ctx.fillRect(p[0] - width / 2, p[1] - width / 2, width, width)
    else {
      ctx.beginPath()
      ctx.arc(p[0], p[1], width / 2 * (tool === 'pen' ? p[2] : 1), 0, 2 * Math.PI)
      ctx.fill()
    }
  } else {
    let lineWidth = width
    let x = from ? (p[from - 3] + p[from]) / 2 : p[0]
    let y = from ? (p[from - 2] + p[from + 1]) / 2 : p[1]
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let i = from; i < p.length; i += 3) {
      const last = i + 3 === p.length
      if (last && live) break
      if (tool === 'pen') {
        const size = width * p[i + 2]
        if (size && size !== lineWidth) {
          if (i > from) ctx.stroke()
          ctx.lineWidth = lineWidth = size
          ctx.beginPath()
          ctx.moveTo(x, y)
        }
      }
      x = last ? p[i] : (p[i] + p[i + 3]) / 2
      y = last ? p[i + 1] : (p[i + 1] + p[i + 4]) / 2
      ctx.quadraticCurveTo(p[i], p[i + 1], x, y)
    }
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

export function paintSelection(ctx: CanvasRenderingContext2D, strokes: DrawingStroke[], view: View, marquee?: Box) {
  const unit = 1 / view.scale
  ctx.save()
  ctx.lineWidth = 2 * unit
  ctx.strokeStyle = BLUE
  if (marquee) {
    const { left, top, right, bottom } = marquee
    ctx.setLineDash([5 * unit, 4 * unit])
    ctx.fillStyle = 'rgb(66 133 237 / 10%)'
    ctx.fillRect(left, top, right - left, bottom - top)
    ctx.strokeRect(left, top, right - left, bottom - top)
  } else if (strokes.length) {
    const { left, top, right, bottom, handles } = selectionBox(strokes, view)
    ctx.strokeRect(left, top, right - left, bottom - top)
    ctx.fillStyle = BLUE
    for (const { x, y, rotate, vertical } of handles) {
      ctx.beginPath()
      if (rotate) {
        ctx.strokeStyle = BLUE
        ctx.moveTo(x, vertical === -1 ? top : bottom)
        ctx.lineTo(x, y)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y, 8 * unit, 0, 2 * Math.PI)
      } else {
        ctx.rect(x - 6 * unit, y - 6 * unit, 12 * unit, 12 * unit)
      }
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = unit
      ctx.fill()
      ctx.stroke()
    }
  }
  ctx.restore()
}
