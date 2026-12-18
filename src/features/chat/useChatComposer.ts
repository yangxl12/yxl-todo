import { useLayoutEffect, useRef, useState } from 'react'
import type { ChatSession } from './useChat'

/** A thread remounts on conversation changes, so hydrate once from its in-memory draft. */
export function useChatComposer(drafts: ChatSession['drafts'], id?: string) {
  const [draft, setDraft] = useState(() => drafts.get(id) ?? '')
  const composer = useRef<HTMLTextAreaElement>(null)

  const changeDraft = (value: string) => {
    if (value) drafts.set(id, value)
    else drafts.delete(id)
    setDraft(value)
  }

  // On browsers without field-sizing, measure text again after wrapping or rotation.
  useLayoutEffect(() => {
    const field = composer.current
    if (!field || CSS.supports('field-sizing', 'content')) return
    let width = 0
    const fit = () => {
      if (width === field.clientWidth) return
      width = field.clientWidth
      const previous = field.scrollTop
      field.style.height = 'auto'
      field.style.height = `${field.scrollHeight}px`
      field.scrollTop = previous
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(field)
    return () => observer.disconnect()
  }, [draft])

  return { composer, draft, changeDraft }
}
