import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { cx } from '../../lib/utils'

/* A phone says "hold this" with a long press; a mouse has no such gesture, so
   the same intent arrives as a short pull. Both end in the same place: the
   card lifts out of the list and the rest make room for it. */
const HOLD_MS = 300
const TOUCH_SLOP = 8
const MOUSE_SLOP = 6
/* Long enough to read as a settle, short enough that nothing feels stuck. */
const SETTLE_MS = 200
/* The drop hands the list a new order and React commits it a few frames
   later. Offsets must not transition across that commit, so the list keeps its
   transitions switched off until the commit is certainly behind us. */
const COMMIT_QUIET_MS = 320
const EDGE_ZONE = 88
const MAX_SCROLL_STEP = 16

interface Session {
  card: HTMLElement
  id: string
  from: number
  to: number
  pointerId: number
  pointerType: string
  startX: number
  startY: number
  clientY: number
  scrollStart: number
  offset: number
  origin: number
  tops: number[]
  heights: number[]
  gap: number
  active: boolean
  hold: number | null
  frame: number | null
  settle: number | null
}

/** The order the list would have if the lifted card landed at `to`. */
function orderAfter(from: number, to: number, count: number): number[] {
  const order: number[] = []
  for (let index = 0; index < count; index += 1) {
    if (index !== from) order.push(index)
  }
  order.splice(to, 0, from)
  return order
}

/** Where every card sits in that order — measured from the same origin as the
 *  resting layout, so a shift is simply the difference between the two. */
function layoutPositions(order: number[], origin: number, heights: number[], gap: number): number[] {
  const positions = new Array<number>(heights.length)
  let y = origin
  for (const index of order) {
    positions[index] = y
    y += heights[index] + gap
  }
  return positions
}

interface SortableGoalListProps<T extends { id: string; title: string }> {
  items: T[]
  /** `to` counts the other cards, so it is the slot the card should occupy
   *  once it has been lifted out of the list. */
  onReorder: (id: string, to: number) => void
  manual: boolean
  className?: string
  children: (item: T) => ReactNode
}

export function SortableGoalList<T extends { id: string; title: string }>({
  items,
  onReorder,
  manual,
  className,
  children,
}: SortableGoalListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const sessionRef = useRef<Session | null>(null)
  const itemsRef = useRef(items)
  useEffect(() => {
    itemsRef.current = items
  })
  const blockClick = useRef(0)
  const commitTimer = useRef<number | undefined>(undefined)
  const [dragId, setDragId] = useState<string | null>(null)
  const [pressedId, setPressedId] = useState<string | null>(null)
  const [over, setOver] = useState(0)
  const [settling, setSettling] = useState(false)
  const keyboardReorder = manual && items.length > 1

  /* The lifted card follows the finger through a CSS variable instead of a
     re-render: a list of cards should not reconcile itself on every pixel. */
  const paint = useCallback(() => {
    const session = sessionRef.current
    if (!session) return
    session.card.style.setProperty('--drag-y', `${session.offset}px`)
    const count = session.heights.length
    const center = session.tops[session.from] + session.offset + session.heights[session.from] / 2
    let to = 0
    for (let index = 0; index < count; index += 1) {
      if (index === session.from) continue
      if (center < session.tops[index] + session.heights[index] / 2) break
      to += 1
    }
    if (to !== session.to) {
      session.to = to
      setOver(to)
    }
  }, [])

  const lift = useCallback(() => {
    const session = sessionRef.current
    const container = containerRef.current
    if (!session || !container || session.active) return
    /* A quick second drag may begin while the previous drop is still inside
       its quiet window; the new one wants its transitions back. */
    window.clearTimeout(commitTimer.current)
    container.removeAttribute('data-committing')
    const cards = Array.from(container.children) as HTMLElement[]
    if (!cards.length) return
    const scroll = window.scrollY
    const rects = cards.map((card) => card.getBoundingClientRect())
    session.tops = rects.map((rect) => rect.top + scroll)
    session.heights = rects.map((rect) => rect.height)
    session.origin = session.tops[0] ?? 0
    session.gap = Number.parseFloat(getComputedStyle(container).rowGap) || 0
    session.active = true
    session.to = session.from
    session.offset = 0
    if (session.hold !== null) {
      window.clearTimeout(session.hold)
      session.hold = null
    }
    session.card.style.setProperty('--drag-y', '0px')
    document.body.classList.add('is-reordering')
    setSettling(false)
    setPressedId(null)
    setOver(session.from)
    setDragId(session.id)
    if (navigator.vibrate) navigator.vibrate(10)

    /* Holding a card near an edge walks the page, so a goal can be carried
       past the fold without letting go. */
    const step = () => {
      const current = sessionRef.current
      if (!current || !current.active) return
      const viewport = window.innerHeight
      let delta = 0
      if (current.clientY < EDGE_ZONE) {
        delta = -Math.ceil(((EDGE_ZONE - current.clientY) / EDGE_ZONE) * MAX_SCROLL_STEP)
      } else if (current.clientY > viewport - EDGE_ZONE) {
        delta = Math.ceil(((current.clientY - (viewport - EDGE_ZONE)) / EDGE_ZONE) * MAX_SCROLL_STEP)
      }
      /* The page smooth-scrolls by default; a drag needs the step now. */
      if (delta !== 0) window.scrollBy({ top: delta, left: 0, behavior: 'instant' })
      const offset = current.clientY - current.startY + (window.scrollY - current.scrollStart)
      if (offset !== current.offset) {
        current.offset = offset
        paint()
      }
      current.frame = window.requestAnimationFrame(step)
    }
    session.frame = window.requestAnimationFrame(step)
  }, [paint])

  const cancel = useCallback(() => {
    const session = sessionRef.current
    if (!session || session.active) return
    if (session.hold !== null) window.clearTimeout(session.hold)
    sessionRef.current = null
    setPressedId(null)
  }, [])

  const drop = useCallback(() => {
    const session = sessionRef.current
    const container = containerRef.current
    if (!session || !container) return
    if (session.hold !== null) {
      window.clearTimeout(session.hold)
      session.hold = null
    }
    if (session.frame !== null) {
      window.cancelAnimationFrame(session.frame)
      session.frame = null
    }
    // Pointer release can arrive before the animation frame for the last move.
    const offset = session.clientY - session.startY + (window.scrollY - session.scrollStart)
    if (session.offset !== offset) {
      session.offset = offset
      paint()
    }
    const count = session.heights.length
    const positions = layoutPositions(
      orderAfter(session.from, session.to, count),
      session.origin,
      session.heights,
      session.gap,
    )
    const target = positions[session.from] - session.tops[session.from]
    const moved = session.to !== session.from
    session.active = false
    setPressedId(null)
    /* A press that turned into a drag must not also count as a tap on
       whatever happened to sit under the finger. */
    blockClick.current = performance.now() + 320
    setSettling(true)
    /* The transition has to be in place before the target offset lands,
       otherwise the card teleports to its slot and only then smooths out. */
    session.frame = window.requestAnimationFrame(() => {
      session.card.style.setProperty('--drag-y', `${target}px`)
      session.frame = null
    })
    if (moved && navigator.vibrate) navigator.vibrate(6)
    const id = session.id
    const to = session.to
    session.settle = window.setTimeout(() => {
      const list = containerRef.current
      /* The cards are about to move in the document on this frame. Their
         offsets have to drop with them: leaving the transition on would make
         every card animate the old offset back to zero, and the whole list
         visibly slides after the card has already landed. The flag lives on a
         data attribute because React owns `className` here and would wipe a
         hand-added class on the very render that follows. */
      list?.setAttribute('data-committing', '')
      session.card.style.removeProperty('--drag-y')
      sessionRef.current = null
      document.body.classList.remove('is-reordering')
      setDragId(null)
      setPressedId(null)
      setSettling(false)
      if (moved) onReorder(id, to)
      commitTimer.current = window.setTimeout(() => {
        list?.removeAttribute('data-committing')
      }, COMMIT_QUIET_MS)
    }, SETTLE_MS)
  }, [onReorder, paint])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const session = sessionRef.current
      if (!session || event.pointerId !== session.pointerId) return
      session.clientY = event.clientY
      if (!session.active) {
        const slop = session.pointerType === 'mouse' ? MOUSE_SLOP : TOUCH_SLOP
        const travel = Math.abs(event.clientX - session.startX) + Math.abs(event.clientY - session.startY)
        if (travel <= slop) return
        // A finger that travels before the hold matures was scrolling, and
        // scrolling wins.
        if (session.pointerType !== 'mouse') {
          cancel()
          return
        }
        lift()
      }
    }
    const onUp = (event: PointerEvent) => {
      const session = sessionRef.current
      if (!session || event.pointerId !== session.pointerId) return
      if (!session.active) {
        cancel()
        return
      }
      if (event.type === 'pointerup') session.clientY = event.clientY
      drop()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [cancel, drop, lift])

  /* Bound once and non-passive: while a card is lifted the page must not
     scroll under it, but the moment before the hold matures it still should. */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onTouchMove = (event: TouchEvent) => {
      if (sessionRef.current?.active && event.cancelable) event.preventDefault()
    }
    container.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => container.removeEventListener('touchmove', onTouchMove)
  }, [])

  /* Leaving the page mid-drag must not leave the body unable to select text
     or the list stuck in its grabbing cursor. */
  useEffect(() => () => {
    window.clearTimeout(commitTimer.current)
    const session = sessionRef.current
    if (session) {
      if (session.hold !== null) window.clearTimeout(session.hold)
      if (session.frame !== null) window.cancelAnimationFrame(session.frame)
      if (session.settle !== null) window.clearTimeout(session.settle)
    }
    document.body.classList.remove('is-reordering')
  }, [])

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (sessionRef.current) return
    if (!event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const target = event.target as HTMLElement | null
    // Form controls and links keep their own gestures.
    if (!target || target.closest('button, input, textarea, select, a')) return
    const card = target.closest<HTMLElement>('.goal-item')
    if (!card || card.parentElement !== containerRef.current) return
    const from = Number(card.dataset.index)
    const goal = itemsRef.current[from]
    if (!goal) return
    const session: Session = {
      card,
      id: goal.id,
      from,
      to: from,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      clientY: event.clientY,
      scrollStart: window.scrollY,
      offset: 0,
      origin: 0,
      tops: [],
      heights: [],
      gap: 0,
      active: false,
      hold: null,
      frame: null,
      settle: null,
    }
    sessionRef.current = session
    setPressedId(goal.id)
    if (event.pointerType === 'mouse') return
    session.hold = window.setTimeout(() => {
      if (sessionRef.current === session && !session.active) lift()
    }, HOLD_MS)
  }

  const handleClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (performance.now() < blockClick.current) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, id: string, index: number) => {
    if (!event.altKey || event.target !== event.currentTarget || sessionRef.current) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const to = index + (event.key === 'ArrowUp' ? -1 : 1)
    if (to >= 0 && to < items.length) onReorder(id, to)
  }

  const session = sessionRef.current
  const positions =
    session && dragId !== null
      ? layoutPositions(
          orderAfter(session.from, over, session.heights.length),
          session.origin,
          session.heights,
          session.gap,
        )
      : null

  return (
    <div
      ref={containerRef}
      className={cx('goal-list', 'is-reorderable', className, dragId !== null && 'is-reordering')}
      onPointerDown={handlePointerDown}
      onClickCapture={handleClickCapture}
    >
      {items.map((item, index) => {
        const dragging = dragId === item.id
        const position = positions?.[index]
        const shift = position !== undefined && session && !dragging ? position - session.tops[index] : 0
        return (
          <div
            key={item.id}
            data-index={index}
            role={keyboardReorder ? 'group' : undefined}
            aria-label={keyboardReorder ? item.title : undefined}
            aria-keyshortcuts={keyboardReorder ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            tabIndex={keyboardReorder ? 0 : undefined}
            onKeyDown={keyboardReorder ? (event) => handleKeyDown(event, item.id, index) : undefined}
            className={cx(
              'goal-item',
              pressedId === item.id && 'is-pressed',
              dragging && 'is-dragging',
              dragging && settling && 'is-settling',
            )}
            style={{ '--shift': `${shift}px` } as CSSProperties}
          >
            {children(item)}
          </div>
        )
      })}
    </div>
  )
}
