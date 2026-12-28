import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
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
const TURN_MS = 310
const TURN_EASE = 'cubic-bezier(0.22, 0.82, 0.26, 1)'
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
  children: (item: T, count: ReactNode) => ReactNode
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
    width: number
    offset: number
    axis: null | 'x' | 'y'
    pulled: boolean
    lastX: number
    lastT: number
    vx: number
  } | null>(null)
  const turning = useRef<1 | -1 | null>(null)
  const queued = useRef<1 | -1 | null>(null)
  const timer = useRef<number | null>(null)
  const dragFrame = useRef<number | null>(null)
  const muteClick = useRef(false)
  const shown = useRef(index)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      if (dragFrame.current !== null) window.cancelAnimationFrame(dragFrame.current)
    },
    [],
  )

  /* The rail is moved by hand rather than through state: a re-render per
     pointermove is what makes a swipe stutter on a phone. */
  const place = useCallback((x: number, duration = 0) => {
    const node = track.current
    if (!node) return
    node.style.transition = duration && !preferStill() ? `transform ${duration}ms ${TURN_EASE}` : 'none'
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

  const finishTurn = useCallback(() => {
    if (timer.current === null || !turning.current) return
    window.clearTimeout(timer.current)
    timer.current = null
    onStep(turning.current)
  }, [onStep])

  const turn = useCallback(
    (delta: 1 | -1, offset = 0, speed = 0) => {
      const width = viewport.current?.clientWidth ?? 0
      if (!width || total < 2) return
      // A long pull or fast flick leaves less travel for the easing phase.
      const remaining = Math.abs(-delta * width - offset) / width
      const duration = preferStill() ? 0 : Math.round(Math.max(150,
        TURN_MS * Math.sqrt(remaining) - Math.min(60, Math.abs(speed) * 35),
      ))
      viewport.current?.style.setProperty('--turn-time', `${duration}ms`)
      const arriving = heightOf(delta)
      if (arriving) setHeight(arriving)
      turning.current = delta
      place(-delta * width, duration)
      // No transitionend is emitted when the drag already reached the edge.
      timer.current = window.setTimeout(finishTurn, duration && remaining ? duration + 80 : 0)
    },
    [heightOf, finishTurn, place, total],
  )

  /* The card that just arrived is the middle one; dropping the temporary shift
     in the same frame it is committed keeps the seam invisible. */
  useLayoutEffect(() => {
    const arrived = shown.current !== index
    shown.current = index
    if (arrived && turning.current) {
      turning.current = null
      place(0)
      const again = queued.current
      queued.current = null
      if (again) {
        // Commit the recentered track before starting a queued transition.
        void track.current?.offsetWidth
        turn(again)
        return
      }
    }
    const current = heightOf(0)
    if (current) setHeight(current)
  }, [heightOf, index, place, total, turn])

  /* Content that reflows — a longer quote, a wider window, a loaded font —
     hands the deck its new height without a jump. */
  useEffect(() => {
    const node = track.current?.querySelector<HTMLElement>('[data-slot="0"]')
    if (!node) return
    const observer = new ResizeObserver(() => {
      if (!turning.current) setHeight(node.offsetHeight)
    })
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

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || total < 2) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    step(event.key === 'ArrowLeft' ? -1 : 1)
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
      width: event.currentTarget.clientWidth,
      offset: base,
      axis: null,
      pulled: false,
      lastX: event.clientX,
      lastT: performance.now(),
      vx: 0,
    }
    place(base)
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
    const pulled = active.base + dx
    active.offset = active.width ? Math.max(-active.width, Math.min(active.width, pulled)) : pulled
    if (dragFrame.current === null) {
      dragFrame.current = window.requestAnimationFrame(() => {
        dragFrame.current = null
        if (gesture.current === active && track.current) {
          track.current.style.transform = `translate3d(${active.offset}px, 0, 0)`
        }
      })
    }
  }

  const release = (cancelled: boolean) => {
    const active = gesture.current
    gesture.current = null
    if (dragFrame.current !== null) {
      window.cancelAnimationFrame(dragFrame.current)
      dragFrame.current = null
    }
    setDragging(false)
    if (!active) return
    if (active.pulled) muteClick.current = true
    if (active.axis !== 'x' || cancelled) {
      place(0, 210)
      return
    }
    const x = active.offset
    // 手指停下来再松开，不该被最后一段速度带走。
    const speed = performance.now() - active.lastT > 120 ? 0 : active.vx
    const thrown = Math.abs(speed) > FLICK && Math.abs(x) > FLICKED
    let delta: 1 | -1 | 0 = 0
    if (Math.abs(x) > SWIPE) delta = x < 0 ? 1 : -1
    else if (thrown) delta = speed > 0 ? -1 : 1
    if (delta) turn(delta, x, speed)
    else {
      place(0, 210)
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

  return (
    <section
      className={cx('deck', `deck-${tone}`, dragging && 'is-dragging')}
      aria-roledescription="轮播"
      aria-label={label}
      aria-keyshortcuts={total > 1 ? 'ArrowLeft ArrowRight' : undefined}
      tabIndex={total > 1 ? 0 : undefined}
      onKeyDown={onKeyDown}
    >
      <div
        className="deck-viewport"
        ref={viewport}
        style={height ? { height: `var(--paired-size, ${height}px)`, transition: `height var(--turn-time, ${TURN_MS}ms) ${TURN_EASE}` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => release(false)}
        onPointerCancel={() => release(true)}
        onClickCapture={onClickCapture}
      >
        <div className="deck-track" ref={track} onTransitionEnd={(event) => {
          if (event.target === event.currentTarget && event.propertyName === 'transform') finishTurn()
        }}>
          {SLOTS.map((slot) => {
            const at = ((index + slot) % total + total) % total
            const count = total > 1 ? (
              <div className="deck-controls">
                <button type="button" className="deck-previous" aria-label="上一张" title="上一张" onClick={() => step(-1)}>
                  <Icon name="chevronLeft" size={17} />
                </button>
                <span className="deck-count tabular" aria-hidden="true"><b>{at + 1}</b> / {total}</span>
                <button type="button" className="deck-next" aria-label="下一张" title="下一张" onClick={() => step(1)}>
                  <Icon name="chevronRight" size={17} />
                  <Icon name="refresh" className="deck-cycle" size={18} />
                </button>
              </div>
            ) : null
            return (
              <div
                className="deck-slide"
                key={slot}
                data-slot={slot}
                aria-hidden={slot !== 0}
                inert={slot !== 0}
                style={{ transform: `translate3d(${slot * 100}%, 0, 0)` }}
              >
                {children(items[at], count)}
              </div>
            )
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce(items[index], index)}
      </p>
    </section>
  )
}
