import { useEffect, useState } from 'react'

const narrow = '(max-width: 979px)'

export function useBrowsePanel(page: string | undefined) {
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(() => window.matchMedia(narrow).matches)
  const overlay = open && mobile

  useEffect(() => {
    const media = window.matchMedia(narrow)
    const resize = () => {
      setMobile(media.matches)
      setOpen(false)
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    if (mobile) setOpen(false)
  }, [mobile, page])

  const close = () => {
    setOpen(false)
    document.getElementById('idea-browse-trigger')?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!overlay) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [overlay])

  return { open, overlay, close, toggle: () => setOpen(value => !value) }
}
