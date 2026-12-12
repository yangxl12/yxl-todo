import { useEffect, useRef } from 'react'

const INSET = '--task-keyboard-inset'
const INPUT_GAP = 12

export function useTaskInputViewport() {
  const viewRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const viewport = window.visualViewport
    const topbar = document.querySelector('.topbar')
    let frame = 0
    let settleTimer = 0
    let activeCard: Element | null = null

    const revealInput = () => {
      const field = document.activeElement
      const input = view.contains(field) && field?.matches('.task-add input') ? field : null
      const card = input?.closest('.goal-card') ?? null
      if (card !== activeCard) {
        cardObserver.disconnect()
        if (card) cardObserver.observe(card)
        activeCard = card
      }
      if (!input || (viewport && viewport.scale !== 1)) {
        view.style.removeProperty(INSET)
        return
      }

      const height = viewport?.height ?? window.innerHeight
      const top = viewport?.offsetTop ?? 0
      // An overlay keyboard leaves the document at full height. Give the last
      // card enough room to scroll past it, even while Safari pans the viewport.
      const inset = Math.max(0, Math.ceil(window.innerHeight - height))
      if (inset) view.style.setProperty(INSET, `${inset}px`)
      else view.style.removeProperty(INSET)

      const box = input.getBoundingClientRect()
      const headerBottom = Math.max(top, topbar?.getBoundingClientRect().bottom ?? top)
      const keyboardTop = top + height
      const addTop = document.querySelector('.floating-add')?.getBoundingClientRect().top ?? keyboardTop
      const controlsTop = Math.min(addTop, keyboardTop)
      const bottom = controlsTop - headerBottom >= box.height + 2 * INPUT_GAP ? controlsTop : keyboardTop
      const delta = box.bottom > bottom - INPUT_GAP
        ? box.bottom - bottom + INPUT_GAP
        : Math.min(0, box.top - headerBottom - INPUT_GAP)

      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' })
    }

    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        revealInput()
      })
    }
    const cardObserver = new ResizeObserver(schedule)

    const afterKeyboard = () => {
      schedule()
      // The browser can scroll the caret on its own as the keyboard settles.
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(revealInput, 260)
    }

    view.addEventListener('focusin', afterKeyboard)
    view.addEventListener('focusout', schedule)
    viewport?.addEventListener('resize', afterKeyboard)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('resize', afterKeyboard)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(settleTimer)
      cardObserver.disconnect()
      view.removeEventListener('focusin', afterKeyboard)
      view.removeEventListener('focusout', schedule)
      viewport?.removeEventListener('resize', afterKeyboard)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', afterKeyboard)
      view.style.removeProperty(INSET)
    }
  }, [])

  return viewRef
}
