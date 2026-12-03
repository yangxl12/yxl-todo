import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { Icon } from '../../components/Icon'
import { cx } from '../../lib/utils'

const CURSOR_PREFIX = 'shiyan:fire:'
/* A swipe has to mean something: below this the card goes back where it was. */
const SWIPE = 46
/* A short throw turns the card too, as long as the finger leaves fast enough
   and the card has actually travelled: a twitch must not flip the deck. */
const FLICK = 0.45
const FLICKED = 28
const TURN_MS = 340
const TURN_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
/* −1 and +1 are the neighbours. They ride on the same rail, so the turn has
   somewhere to come from and somewhere to go instead of emptying the stage. */
const SLOTS = [-1, 0, 1] as const

function preferStill() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function readCursor(key: string, ids: string[]): number {
  try {
    const saved = localStorage.getItem(CURSOR_PREFIX + key)
    if (saved) {
      const found = ids.indexOf(saved)
      if (found >= 0) return found
    }
  } catch {
    // 存储读不出来就从第一条开始，不影响翻看。
  }
  return 0
}

/**
 * Remembers which card was last read, by id rather than by position, so the
 * content can grow or be reordered without moving the reader somewhere else.
 */
export function useDeckCursor(key: string, ids: string[]) {
  const total = ids.length
  const [raw, setRaw] = useState(() => readCursor(key, ids))
  const index = total ? Math.min(raw, total - 1) : 0

  useEffect(() => {
    if (!total) return
    try {
      localStorage.setItem(CURSOR_PREFIX + key, ids[index])
    } catch {
      // 记不住也不会打断阅读。
    }
  }, [ids, index, key, total])

  const step = useCallback((delta: 1 | -1) => {
    setRaw((current) => (total ? (current + delta + total) % total : 0))
  }, [total])

  return { index, total, step }
}

interface FireDeckProps<T> {
  label: string
  tone: 'method' | 'quote'
  items: T[]
  index: number
  onStep: (delta: 1 | -1) => void
  announce: (item: T, position: number) => string
  children: (item: T, nav: ReactNode, position: number) => ReactNode
}

/**
 * One card at a time, always in order. The three cards of the window sit on one
 * rail and the rail moves: the card leaves to one side while the next arrives
 * from the other, so a swipe never blanks the deck out and never drops frames
 * into React. The deck also carries the height of the card in view, so the
 * sections below slide with the turn instead of jumping under it.
 */
export function FireDeck<T extends { id: string }>({
  label,
  tone,
  items,
  index,
  onStep,
  announce,
  children,
}: FireDeckProps<T>) {
  const total = items.length
  const viewport = useRef<HTMLDivElement | null>(null)
  const track = useRef<HTMLDivElement | null>(null)
  const [height, setHeight] = useState<number>()
  const [dragging, setDragging] = useState(false)

  const gesture = useRef<{
    id: number
    x: number
    y: number
    base: number
    axis: null | 'x' | 'y'
    pulled: boolean
    lastX: number
    lastT: number
    vx: number
  } | null>(null)
  const turning = useRef<1 | -1 | null>(null)
  const queued = useRef<1 | -1 | null>(null)
  const timer = useRef<number | null>(null)
  const muteClick = useRef(false)
  const shown = useRef(index)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  /* The rail is moved by hand rather than through state: a re-render per
     pointermove is what makes a swipe stutter on a phone. */
  const place = useCallback((x: number, glide: boolean) => {
    const node = track.current
    if (!node) return
    node.style.transition = glide && !preferStill() ? `transform ${TURN_MS}ms ${TURN_EASE}` : 'none'
    node.style.transform = `translate3d(${x}px, 0, 0)`
  }, [])

  const position = useCallback(() => {
    const node = track.current
    if (!node) return 0
    const value = window.getComputedStyle(node).transform
    if (!value || value === 'none') return 0
    try {
      return new DOMMatrixReadOnly(value).m41
    } catch {
      return 0
    }
  }, [])

  const heightOf = useCallback((slot: number) => {
    const node = track.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
    return node ? node.offsetHeight : 0
  }, [])

  /* Turn to the neighbour and, once it is in place, let the parent move the
     cursor. Until that commit the card is only shifted, never re-rendered. */
  const turn = useCallback(
    (delta: 1 | -1) => {
      const width = viewport.current?.clientWidth ?? 0
      if (!width || total < 2) return
      const arriving = heightOf(delta)
      if (arriving) setHeight(arriving)
      turning.current = delta
      place(-delta * width, true)
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = null
        onStep(delta)
      }, preferStill() ? 0 : TURN_MS + 40)
    },
    [heightOf, onStep, place, total],
  )

  /* The card that just arrived is the middle one; dropping the temporary shift
     in the same frame it is committed keeps the seam invisible. */
  useLayoutEffect(() => {
    const arrived = shown.current !== index
    shown.current = index
    if (arrived && turning.current) {
      turning.current = null
      place(0, false)
      void track.current?.offsetWidth
      const again = queued.current
      queued.current = null
      if (again) turn(again)
    }
    const current = heightOf(0)
    if (current) setHeight(current)
  }, [heightOf, index, place, total, turn])

  /* Content that reflows — a longer quote, a wider window, a loaded font —
     hands the deck its new height without a jump. */
  useEffect(() => {
    const node = track.current?.querySelector<HTMLElement>('[data-slot="0"]')
    if (!node) return
    const observer = new ResizeObserver(() => setHeight(node.offsetHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [index, total])

  const step = (delta: 1 | -1) => {
    if (turning.current) {
      queued.current = delta
      return
    }
    turn(delta)
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    muteClick.current = false
    // 一次翻页还在走：让它走完，下一把再跟手。
    if (turning.current) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (total < 2) return
    if ((event.target as HTMLElement).closest('button, a, summary')) return
    // 回弹到一半也可以接住：先把这一段位移冻住，再跟着手指走。
    const base = position()
    gesture.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      base,
      axis: null,
      pulled: false,
      lastX: event.clientX,
      lastT: performance.now(),
      vx: 0,
    }
    place(base, false)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current
    if (!active || active.id !== event.pointerId) return
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    if (!active.axis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      active.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (active.axis === 'x') {
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
      }
    }
    if (active.axis !== 'x') return
    active.pulled = true
    const now = performance.now()
    if (now - active.lastT > 8) {
      active.vx = (event.clientX - active.lastX) / (now - active.lastT)
      active.lastX = event.clientX
      active.lastT = now
    }
    const width = viewport.current?.clientWidth ?? 0
    const pulled = active.base + dx
    const held = width ? Math.max(-width, Math.min(width, pulled)) : pulled
    place(held, false)
  }

  const release = (cancelled: boolean) => {
    const active = gesture.current
    gesture.current = null
    setDragging(false)
    if (!active) return
    if (active.pulled) muteClick.current = true
    if (active.axis !== 'x' || cancelled) {
      place(0, true)
      return
    }
    const x = position()
    // 手指停下来再松开，不该被最后一段速度带走。
    const speed = performance.now() - active.lastT > 120 ? 0 : active.vx
    const thrown = Math.abs(speed) > FLICK && Math.abs(x) > FLICKED
    let delta: 1 | -1 | 0 = 0
    if (Math.abs(x) > SWIPE) delta = x < 0 ? 1 : -1
    else if (thrown) delta = speed > 0 ? -1 : 1
    if (delta) turn(delta)
    else {
      place(0, true)
      const back = heightOf(0)
      if (back) setHeight(back)
    }
  }

  /* A drag that ends on a link must not open it. */
  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!muteClick.current) return
    muteClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  const nav = (slot: number) => {
    const at = ((index + slot) % total + total) % total
    return (
      <div className="deck-nav">
        <span className="deck-count" aria-hidden="true">
          <b>{String(at + 1).padStart(2, '0')}</b>
          <span>/ {total}</span>
        </span>
        <div className="deck-arrows">
          <button type="button" className="deck-arrow" onClick={() => step(-1)} aria-label="上一条" title="上一条">
            <Icon name="arrowLeft" size={14} />
          </button>
          <button type="button" className="deck-arrow" onClick={() => step(1)} aria-label="下一条" title="下一条">
            <Icon name="arrowRight" size={14} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <section
      className={cx('deck', `deck-${tone}`, dragging && 'is-dragging')}
      aria-roledescription="轮播"
      aria-label={label}
    >
      <div
        className="deck-viewport"
        ref={viewport}
        style={height ? { height, transition: `height ${TURN_MS}ms ${TURN_EASE}` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => release(false)}
        onPointerCancel={() => release(true)}
        onClickCapture={onClickCapture}
      >
        <div className="deck-track" ref={track}>
          {SLOTS.map((slot) => {
            const at = ((index + slot) % total + total) % total
            return (
              <div
                className="deck-slide"
                key={slot}
                data-slot={slot}
                aria-hidden={slot !== 0}
                inert={slot !== 0}
                style={{ transform: `translate3d(${slot * 100}%, 0, 0)` }}
              >
                {children(items[at], nav(slot), at)}
              </div>
            )
          })}
        </div>
        <span
          className="deck-progress"
          style={{ transform: `scaleX(${total ? (index + 1) / total : 0})` }}
          aria-hidden="true"
        />
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce(items[index], index)}
      </p>
    </section>
  )
}
