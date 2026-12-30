import type { DrawingStroke } from '../../../lib/types'

export interface Point { x: number; y: number }
export interface View extends Point { scale: number }
export interface Box { left: number; top: number; right: number; bottom: number }

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function toWorld(p: Point, view: View): Point {
  return { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale }
}

export function boxBetween(a: Point, b: Point): Box {
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) }
}

// Committed strokes are immutable. Reuse their bounds for selection, erasing and previews.
const boundsCache = new WeakMap<DrawingStroke, Box>()
export function bounds(stroke: DrawingStroke): Box {
  const cached = boundsCache.get(stroke)
  if (cached) return cached
  const { points, width } = stroke
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (let i = 0; i < points.length; i += 3) {
    left = Math.min(left, points[i])
    top = Math.min(top, points[i + 1])
    right = Math.max(right, points[i])
    bottom = Math.max(bottom, points[i + 1])
  }
  const pad = width / 2
  const box = { left: left - pad, top: top - pad, right: right + pad, bottom: bottom + pad }
  boundsCache.set(stroke, box)
  return box
}

export function extent(strokes: DrawingStroke[]): Box {
  const result = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const stroke of strokes) {
    const box = bounds(stroke)
    result.left = Math.min(result.left, box.left)
    result.top = Math.min(result.top, box.top)
    result.right = Math.max(result.right, box.right)
    result.bottom = Math.max(result.bottom, box.bottom)
  }
  return result
}

export function fit(strokes: DrawingStroke[], width: number, height: number, maxScale = 1): View {
  if (!strokes.length) return { x: 0, y: 0, scale: 1 }
  const { left, top, right, bottom } = extent(strokes)
  const scale = Math.min(maxScale, width * .91 / (right - left), height * .91 / (bottom - top))
  return { x: (width - (left + right) * scale) / 2, y: (height - (top + bottom) * scale) / 2, scale }
}

export function inside(box: Box, p: Point, pad = 0) {
  return p.x >= box.left - pad && p.x <= box.right + pad && p.y >= box.top - pad && p.y <= box.bottom + pad
}

export function overlaps(a: Box, b: Box, pad = 0) {
  return a.left <= b.right + pad && a.right >= b.left - pad && a.top <= b.bottom + pad && a.bottom >= b.top - pad
}

export function hits(stroke: DrawingStroke, p: Point, tolerance: number) {
  if (!inside(bounds(stroke), p, tolerance)) return false
  const { points, width } = stroke
  const radius = tolerance + width / 2
  let x = points[0], y = points[1]
  for (let i = 0; i < points.length; i += 3) {
    const dx = points[i] - x, dy = points[i + 1] - y
    const t = clamp(((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    if ((p.x - x - t * dx) ** 2 + (p.y - y - t * dy) ** 2 <= radius ** 2) return true
    x = points[i]
    y = points[i + 1]
  }
  return false
}

// Skip strokes outside the entire sweep before sampling the gap between
// events. Moving across empty paper should not copy the stroke list.
export function eraseBetween(strokes: DrawingStroke[], from: Point, to: Point, radius: number) {
  const sweep = boxBetween(from, to)
  const steps = Math.max(1, Math.ceil(distance(from, to) / radius))
  let remaining: DrawingStroke[] | undefined
  for (let index = 0; index < strokes.length; index++) {
    const stroke = strokes[index]
    let erased = false
    if (overlaps(bounds(stroke), sweep, radius)) {
      for (let i = 1; i <= steps; i++) {
        const x = from.x + (to.x - from.x) * i / steps
        const y = from.y + (to.y - from.y) * i / steps
        if (hits(stroke, { x, y }, radius)) {
          erased = true
          break
        }
      }
    }
    if (erased) remaining ??= strokes.slice(0, index)
    else remaining?.push(stroke)
  }
  return remaining ?? strokes
}

export interface Handle extends Point { horizontal: number; vertical: number; rotate?: boolean }

export function selectionBox(strokes: DrawingStroke[], view: View) {
  const box = extent(strokes)
  const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2
  const rx = Math.max(18 / view.scale, (box.right - box.left) / 2)
  const ry = Math.max(18 / view.scale, (box.bottom - box.top) / 2)
  const handles: Handle[] = []
  for (const horizontal of [-1, 0, 1]) {
    for (const vertical of [-1, 0, 1]) {
      if (!horizontal && !vertical) continue
      handles.push({ x: cx + horizontal * rx, y: cy + vertical * ry, horizontal, vertical })
    }
  }
  const side = view.y + (cy - ry) * view.scale < 44 ? 1 : -1
  const rotate = { x: cx, y: cy + side * (ry + 33 / view.scale), horizontal: 0, vertical: side, rotate: true }
  handles.push(rotate)
  return { left: cx - rx, top: cy - ry, right: cx + rx, bottom: cy + ry, cx, cy, handles }
}

export function transformSelection(strokes: DrawingStroke[], box: ReturnType<typeof selectionBox>,
  start: Point, end: Point, handle?: Handle) {
  const { cx, cy } = box
  const dx = end.x - start.x, dy = end.y - start.y
  const transform = new DOMMatrix()
  if (!handle) {
    transform.translateSelf(dx, dy)
  } else if (handle.rotate) {
    const angle = Math.atan2(end.y - cy, end.x - cx) - Math.atan2(start.y - cy, start.x - cx)
    transform.translateSelf(cx, cy).rotateSelf(angle * 180 / Math.PI).translateSelf(-cx, -cy)
  } else {
    const x = 2 * cx - handle.x, y = 2 * cy - handle.y
    const sx = handle.horizontal ? Math.max(.05, 1 + dx / (handle.x - x)) : 1
    const sy = handle.vertical ? Math.max(.05, 1 + dy / (handle.y - y)) : 1
    transform.translateSelf(x, y).scaleSelf(sx, sy).translateSelf(-x, -y)
  }
  const { a, b, c, d, e, f } = transform
  const scale = Math.sqrt(Math.abs(a * d - b * c))
  return strokes.map(stroke => {
    const points = stroke.points.slice()
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i], y = points[i + 1]
      points[i] = coordinate(a * x + c * y + e)
      points[i + 1] = coordinate(b * x + d * y + f)
    }
    return { ...stroke, points, width: clamp(stroke.width * scale, .1, 1000) }
  })
}

export const coordinate = (value: number) => clamp(Math.round(value * 10) / 10, -1e7, 1e7)
