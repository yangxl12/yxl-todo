import type { Brush, DrawingBoard } from './DrawingBoard'
import { distance, midpoint, type Point } from './geometry'

export function bindPointerInput(canvas: HTMLCanvasElement, board: DrawingBoard, begin: () => Brush) {
  const pointers = new Map<number, Point>()
  let drawing = false
  let usingPen = false
  let panning = false
  let space = false
  const surface = canvas.parentElement!
  let rect = surface.getBoundingClientRect()
  const position = (event: MouseEvent) => ({ x: event.clientX - rect.left, y: event.clientY - rect.top })
  const pressure = (event: PointerEvent) => event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : undefined

  function down(event: PointerEvent) {
    if (event.button > 1 || pointers.size >= 2 || (pointers.size && (usingPen || event.pointerType !== 'touch'))) return
    event.preventDefault()
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(event.pointerId)
    rect = surface.getBoundingClientRect()
    const start = position(event)
    pointers.set(event.pointerId, start)
    if (pointers.size === 2) {
      board.end(true)
      drawing = false
      return
    }
    panning = space || event.button === 1
    usingPen = event.pointerType === 'pen'
    if (!panning) {
      drawing = true
      board.begin(start, begin(), pressure(event))
    }
  }

  function move(event: PointerEvent) {
    const previous = pointers.get(event.pointerId)
    if (!previous) return
    const next = position(event)
    if (pointers.size > 1) {
      const other = [...pointers.values()].find(p => p !== previous)!
      const zoom = Math.max(8, distance(next, other)) / Math.max(8, distance(previous, other))
      board.navigate(midpoint(previous, other), midpoint(next, other), zoom)
    } else if (panning) {
      board.navigate(previous, next, 1)
    } else if (drawing) {
      const samples = event.getCoalescedEvents?.()
      for (const sample of samples?.length ? samples : [event]) board.move(position(sample), pressure(sample))
    }
    pointers.set(event.pointerId, next)
  }

  function up(event: PointerEvent) {
    if (!pointers.delete(event.pointerId) || !drawing) return
    if (event.type === 'pointerup') board.move(position(event), pressure(event))
    board.end()
    drawing = false
  }

  function wheel(event: WheelEvent) {
    event.preventDefault()
    if (pointers.size) return
    rect = surface.getBoundingClientRect()
    const p = position(event)
    board.navigate(p, p, Math.exp(-event.deltaY * .002))
  }

  function spaceKey(event: KeyboardEvent) {
    if (event.code === 'Space') space = event.type === 'keydown'
  }

  function reset() {
    pointers.clear()
    drawing = panning = space = false
    board.end()
  }

  const resize = new ResizeObserver(([{ contentRect }]) => board.resize(contentRect.width, contentRect.height))
  resize.observe(canvas)
  const controller = new AbortController()
  const { signal } = controller
  surface.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', move, { signal })
  canvas.addEventListener('pointerup', up, { signal })
  canvas.addEventListener('pointercancel', up, { signal })
  canvas.addEventListener('lostpointercapture', up, { signal })
  surface.addEventListener('wheel', wheel, { passive: false, signal })
  window.addEventListener('keydown', spaceKey, { signal })
  window.addEventListener('keyup', spaceKey, { signal })
  window.addEventListener('blur', reset, { signal })
  return () => {
    controller.abort()
    resize.disconnect()
  }
}
