import { useEffect, useRef, type PointerEvent } from 'react'

interface Drag {
  pointerId: number
  from: number
  to: number
  y: number
  paint: () => void
  clear: () => void
}

export function useChecklistDrag(move: (from: number, to: number) => void) {
  const drag = useRef<Drag | null>(null)
  useEffect(() => () => drag.current?.clear(), [])

  const start = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    if (drag.current || !event.isPrimary || event.button !== 0) return
    const handle = event.currentTarget
    const list = handle.closest('ul')
    const body = handle.closest('.sheet-body')
    if (!list || !body || list.children.length < 2) return
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)

    const rows = Array.from(list.children) as HTMLElement[]
    const row = rows[from]
    const boxes = rows.map(item => item.getBoundingClientRect())
    const startY = event.clientY
    const startScroll = body.scrollTop
    const maxScroll = body.scrollHeight - body.clientHeight
    let frame = 0
    row.classList.add('is-dragging')

    const session: Drag = {
      from, to: from, y: startY, pointerId: event.pointerId,
      paint() {
        // Measure against the resting rows, even as the sheet scrolls.
        const pointer = session.y + body.scrollTop - startScroll
        const dy = pointer - startY
        row.style.transform = `translateY(${dy}px)`
        let to = from
        while (to > 0 && pointer < boxes[to].top) to--
        while (to < rows.length - 1 && pointer > boxes[to].bottom) to++
        if (to === session.to) return
        session.to = to
        rows.forEach((item, index) => {
          if (index === from) return
          const direction = index >= to && index < from ? 1 : index > from && index <= to ? -1 : 0
          item.style.transform = direction ? `translateY(${direction * boxes[from].height}px)` : ''
        })
      },
      clear() {
        cancelAnimationFrame(frame)
        row.classList.remove('is-dragging')
        for (const item of rows) item.style.removeProperty('transform')
        drag.current = null
      },
    }
    drag.current = session
    const scroll = () => {
      const bounds = body.getBoundingClientRect()
      const edge = Math.min(40, bounds.height / 3)
      if (session.y < bounds.top + edge) body.scrollTop -= 7
      if (session.y > bounds.bottom - edge) body.scrollTop = Math.min(maxScroll, body.scrollTop + 7)
      session.paint()
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)
  }

  const track = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current.y = event.clientY
  }

  const finish = (event: PointerEvent<HTMLButtonElement>) => {
    const session = drag.current
    if (!session || session.pointerId !== event.pointerId) return
    const dropped = event.type === 'pointerup'
    if (dropped) {
      track(event)
      session.paint()
    }
    session.clear()
    if (dropped && session.from !== session.to) move(session.from, session.to)
  }

  return { start, track, finish }
}
