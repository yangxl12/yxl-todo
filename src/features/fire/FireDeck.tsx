import {
  useCallback,
  useEffect,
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
const EDGE = 34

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

interface FireDeckProps {
  label: string
  tone: 'paper' | 'ember'
  index: number
  total: number
  announcement: string
  onStep: (delta: 1 | -1) => void
  children: (nav: ReactNode) => ReactNode
}

/**
 * One card at a time, always in order. On a phone the card follows the finger;
 * on a wide screen the same move lives on two buttons. Both end in one turn,
 * so the page has a single way of changing cards.
 */
export function FireDeck({
  label,
  tone,
  index,
  total,
  announcement,
  onStep,
  children,
}: FireDeckProps) {
  const [motion, setMotion] = useState({ x: 0, opacity: 1, glide: false })
  const [dragging, setDragging] = useState(false)
  const stage = useRef<HTMLDivElement | null>(null)
  const gesture = useRef<{
    id: number
    x: number
    y: number
    axis: null | 'x' | 'y'
    pulled: boolean
  } | null>(null)
  const frame = useRef(0)
  const muteClick = useRef(false)

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  /* The next card arrives from the side it would have come from, so a swipe and
     a button press read as the same movement. */
  const turn = useCallback((delta: 1 | -1) => {
    cancelAnimationFrame(frame.current)
    onStep(delta)
    setMotion({ x: delta * EDGE, opacity: 0, glide: false })
    frame.current = requestAnimationFrame(() => {
      void stage.current?.offsetWidth
      setMotion({ x: 0, opacity: 1, glide: true })
    })
  }, [onStep])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // 新的一次按下让上一次拖拽的静音作废，免得吞掉这一次点击。
    muteClick.current = false
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as HTMLElement).closest('button, a, summary')) return
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, pulled: false }
    setMotion((current) => ({ ...current, glide: false }))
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
    setMotion({ x: dx, opacity: Math.max(0.6, 1 - Math.abs(dx) / 460), glide: false })
  }

  const release = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const active = gesture.current
    gesture.current = null
    setDragging(false)
    if (!active) return
    if (active.pulled) muteClick.current = true
    if (active.axis !== 'x') {
      setMotion({ x: 0, opacity: 1, glide: true })
      return
    }
    const dx = event.clientX - active.x
    const delta = cancelled ? 0 : dx <= -SWIPE ? 1 : dx >= SWIPE ? -1 : 0
    if (delta) turn(delta)
    else setMotion({ x: 0, opacity: 1, glide: true })
  }

  /* A drag that ends on a link must not open it. */
  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!muteClick.current) return
    muteClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  const nav = (
    <div className="deck-nav">
      <span className="deck-count" aria-hidden="true">
        <b>{String(index + 1).padStart(2, '0')}</b>
        <span>/ {total}</span>
      </span>
      <div className="deck-arrows">
        <button type="button" className="deck-arrow" onClick={() => turn(-1)} aria-label="上一条" title="上一条">
          <Icon name="arrowLeft" size={14} />
        </button>
        <button type="button" className="deck-arrow" onClick={() => turn(1)} aria-label="下一条" title="下一条">
          <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </div>
  )

  return (
    <section
      className={cx('deck', `deck-${tone}`, dragging && 'is-dragging')}
      aria-roledescription="轮播"
      aria-label={label}
    >
      <div
        className="deck-viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => release(event, false)}
        onPointerCancel={(event) => release(event, true)}
        onClickCapture={onClickCapture}
      >
        <div
          className="deck-stage"
          ref={stage}
          style={{
            transform: `translate3d(${motion.x}px, 0, 0)`,
            opacity: motion.opacity,
            transition: motion.glide
              ? 'transform 360ms var(--ease-out), opacity 240ms ease-out'
              : 'none',
          }}
        >
          {children(nav)}
          <span
            className="deck-progress"
            style={{ transform: `scaleX(${total ? (index + 1) / total : 0})` }}
            aria-hidden="true"
          />
        </div>
      </div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  )
}
