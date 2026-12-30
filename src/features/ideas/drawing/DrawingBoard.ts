import type { DrawingStroke } from '../../../lib/types'
import {
  bounds, boxBetween, clamp, coordinate, distance, eraseBetween, fit, hits, inside, overlaps, selectionBox, toWorld,
  transformSelection, type Handle, type Point, type View,
} from './geometry'
import { clearLayer, paintSelection, paintStroke, setView } from './paint'

export type Tool = 'select' | 'eraser' | DrawingStroke['tool']
export interface Brush { tool: Tool; color: string; width: number }
export interface BoardState { canUndo: boolean; canRedo: boolean; selected: boolean; empty: boolean }

type Gesture =
  | { kind: 'draw'; stroke: DrawingStroke; painted: number }
  | { kind: 'erase'; last: Point; remaining: DrawingStroke[] }
  | { kind: 'select'; start: Point; end: Point }
  | { kind: 'transform'; start: Point; end: Point; box: ReturnType<typeof selectionBox>; handle?: Handle }

export class DrawingBoard {
  private readonly base: CanvasRenderingContext2D
  private readonly overlay: CanvasRenderingContext2D
  private past: DrawingStroke[][] = []
  private future: DrawingStroke[][] = []
  private selected: DrawingStroke[] = []
  private gesture?: Gesture
  private ratio = 1
  private frame = 0
  private view: View = { x: 0, y: 0, scale: 1 }
  private renderedView = this.view
  private settle?: number
  private lastState?: BoardState

  constructor(base: HTMLCanvasElement, overlay: HTMLCanvasElement, private strokes: DrawingStroke[],
    private onState: (state: BoardState) => void, private onEdit: (strokes: DrawingStroke[]) => void) {
    this.base = base.getContext('2d')!
    this.overlay = overlay.getContext('2d')!
    this.notify()
  }

  private notify() {
    const state = {
      canUndo: !!this.past.length, canRedo: !!this.future.length,
      selected: !!this.selected.length, empty: !this.strokes.length,
    }
    const last = this.lastState
    if (last && state.canUndo === last.canUndo && state.canRedo === last.canRedo &&
      state.selected === last.selected && state.empty === last.empty) return
    this.lastState = state
    this.onState(state)
  }

  resize(width: number, height: number) {
    if (width < 1 || height < 1) return
    this.end()
    // Bound the two backing buffers even on very dense displays.
    this.ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(4_000_000 / (width * height)))
    for (const { canvas } of [this.base, this.overlay]) {
      canvas.width = Math.round(width * this.ratio)
      canvas.height = Math.round(height * this.ratio)
    }
    this.fitAll()
  }

  fitAll() {
    this.view = fit(this.strokes, this.base.canvas.width / this.ratio, this.base.canvas.height / this.ratio)
    this.redraw()
  }

  navigate(from: Point, to: Point, zoom: number) {
    const anchor = toWorld(from, this.view)
    const scale = clamp(this.view.scale * zoom, .05, 12)
    this.view = { x: to.x - anchor.x * scale, y: to.y - anchor.y * scale, scale }
    // Move the two cached layers together during a pinch. Repaint in world
    // coordinates once the gesture settles to restore detail at the new scale.
    const ratio = scale / this.renderedView.scale
    const x = this.view.x - this.renderedView.x * ratio
    const y = this.view.y - this.renderedView.y * ratio
    const transform = `matrix(${ratio},0,0,${ratio},${x},${y})`
    this.base.canvas.style.transform = this.overlay.canvas.style.transform = transform
    clearTimeout(this.settle)
    this.settle = window.setTimeout(() => this.redraw(), 100)
  }

  private redraw() {
    this.stopFrame()
    clearTimeout(this.settle)
    this.renderedView = this.view
    for (const ctx of [this.base, this.overlay]) {
      ctx.canvas.style.transform = ''
      clearLayer(ctx)
      setView(ctx, this.view, this.ratio)
    }
    const selection = new Set(this.selected)
    const current = this.gesture?.kind === 'erase' ? this.gesture.remaining : this.strokes
    this.base.canvas.style.opacity = selection.size ? '.52' : '1'
    this.overlay.canvas.style.opacity = '1'
    const { width, height } = this.base.canvas
    const viewport = boxBetween(toWorld({ x: 0, y: 0 }, this.view),
      toWorld({ x: width / this.ratio, y: height / this.ratio }, this.view))
    for (const stroke of current) {
      // Leave room for angled square caps and antialiasing at the edge.
      if (!selection.has(stroke) && overlaps(bounds(stroke), viewport, stroke.width + 1 / this.view.scale)) {
        paintStroke(this.base, stroke)
      }
    }
    if (selection.size) this.paintOverlay()
  }

  private paintOverlay() {
    const gesture = this.gesture
    if (gesture?.kind === 'draw') {
      paintStroke(this.overlay, gesture.stroke, gesture.painted, true)
      gesture.painted = gesture.stroke.points.length - 3
      return
    }
    clearLayer(this.overlay)
    const selected = gesture?.kind === 'transform' ? this.transformed(gesture) : this.selected
    for (const stroke of selected) paintStroke(this.overlay, stroke)
    const marquee = gesture?.kind === 'select' ? boxBetween(gesture.start, gesture.end) : undefined
    paintSelection(this.overlay, selected, this.view, marquee)
  }

  private schedule() {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      if (!this.gesture || this.gesture.kind === 'erase') this.redraw()
      else this.paintOverlay()
    })
  }

  private stopFrame() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }

  private transformed(g: Extract<Gesture, { kind: 'transform' }>) {
    return transformSelection(this.selected, g.box, g.start, g.end, g.handle)
  }

  private select(next: DrawingStroke[]) {
    if (!this.selected.length && !next.length) return
    this.selected = next
    this.redraw()
    this.notify()
  }

  deselect() {
    this.end()
    this.select([])
  }

  selectAll() {
    this.end()
    this.select(this.strokes)
  }

  removeSelection() {
    const selected = new Set(this.selected)
    if (selected.size) this.commit(this.strokes.filter(stroke => !selected.has(stroke)))
  }

  clear() {
    if (this.strokes.length) this.commit([])
  }

  private commit(next: DrawingStroke[], selected: DrawingStroke[] = [], added?: DrawingStroke) {
    this.past.push(this.strokes)
    if (this.past.length > 80) this.past.shift()
    this.future = []
    this.strokes = next
    this.selected = selected
    if (added) {
      // Only append the finished stroke. The other layer holds transient ink.
      clearLayer(this.overlay)
      paintStroke(this.base, added)
    } else this.redraw()
    this.notify()
    this.onEdit(next)
  }

  history(action: 'undo' | 'redo') {
    this.end()
    const previous = action === 'undo' ? this.past : this.future
    const next = previous.pop()
    if (!next) return
    const reverse = action === 'undo' ? this.future : this.past
    reverse.push(this.strokes)
    this.strokes = next
    this.selected = []
    this.redraw()
    this.notify()
    this.onEdit(next)
  }

  begin(point: Point, brush: Brush, pressure?: number) {
    if (this.frame || this.view !== this.renderedView) this.redraw()
    const start = toWorld(point, this.view)
    const { tool, width, color } = brush
    if (tool === 'select') {
      if (this.selected.length) {
        const box = selectionBox(this.selected, this.view)
        const handle = box.handles.find(h => distance(h, start) <= 12 / this.view.scale)
        if (handle || inside(box, start)) {
          this.gesture = { kind: 'transform', start, end: start, box, handle }
          return
        }
        this.select([])
      }
      this.gesture = { kind: 'select', start, end: start }
    } else if (tool === 'eraser') {
      this.gesture = { kind: 'erase', remaining: this.strokes, last: start }
    } else {
      this.overlay.canvas.style.opacity = tool === 'highlighter' ? '.26' : '1'
      this.gesture = { kind: 'draw', painted: 0, stroke: { tool, color, width, points: [] } }
    }
    this.move(point, pressure)
  }

  move(point: Point, pressure?: number) {
    const g = this.gesture
    if (!g) return
    const p = toWorld(point, this.view)
    if (g.kind === 'draw') {
      const points = g.stroke.points
      const n = points.length
      const length = n ? Math.hypot(points[n - 3] - p.x, points[n - 2] - p.y) * this.view.scale : 0
      if (n && length < .8) return
      const target = pressure == null ? clamp(1.1 - length * .015, .4, 1) : .25 + pressure * .75
      const weight = n ? .7 * points[n - 1] + .3 * target : pressure == null ? .45 : target
      points.push(coordinate(p.x), coordinate(p.y), g.stroke.tool === 'pen' ? Math.round(weight * 20) / 20 : 1)
    } else if (g.kind === 'erase') {
      const remaining = eraseBetween(g.remaining, g.last, p, 9 / this.view.scale)
      g.last = p
      if (remaining === g.remaining) return
      g.remaining = remaining
    } else g.end = p
    this.schedule()
  }

  end(cancel = false) {
    const g = this.gesture
    if (!g) return
    this.gesture = undefined
    this.stopFrame()
    if (cancel) return g.kind === 'draw' ? clearLayer(this.overlay) : this.redraw()
    if (g.kind === 'draw') {
      this.commit([...this.strokes, g.stroke], [], g.stroke)
    } else if (g.kind === 'erase') {
      if (g.remaining !== this.strokes) this.commit(g.remaining)
    } else if (g.kind === 'transform') {
      if (distance(g.start, g.end) * this.view.scale < 2) return this.paintOverlay()
      const next = this.transformed(g)
      const replacements = new Map(this.selected.map((s, i) => [s, next[i]]))
      this.commit(this.strokes.map(s => replacements.get(s) ?? s), next)
    } else {
      clearLayer(this.overlay)
      if (distance(g.start, g.end) * this.view.scale < 5) {
        for (let i = this.strokes.length - 1; i >= 0; i--) {
          const stroke = this.strokes[i]
          if (hits(stroke, g.start, 10 / this.view.scale)) return this.select([stroke])
        }
        this.select([])
      } else {
        const box = boxBetween(g.start, g.end)
        this.select(this.strokes.filter(s => {
          const { left, top, right, bottom } = bounds(s)
          return inside(box, { x: left, y: top }) && inside(box, { x: right, y: bottom })
        }))
      }
    }
  }

  dispose() {
    clearTimeout(this.settle)
    this.end()
    this.stopFrame()
  }
}
