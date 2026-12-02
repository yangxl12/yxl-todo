import { useCallback, useEffect, useState } from 'react'
import { scrollToTop } from './utils'

export type TabKey = 'ideas' | 'goals' | 'fire'

export const TABS: Array<{
  key: TabKey
  label: string
  english: string
  title: string
}> = [
  { key: 'goals', label: '目标', english: 'MOMENTUM', title: '拾焰 · 目标' },
  { key: 'ideas', label: '念头', english: 'THOUGHTS', title: '拾焰 · 念头' },
  { key: 'fire', label: '火种', english: 'KINDLING', title: '拾焰 · 火种' },
]

/** `#/ideas/new` writes a thought on the same page a saved one opens. */
const COMPOSER_PATH = 'new'

interface Route {
  tab: TabKey
  /** A thought has its own page under `#/ideas/<id>`. */
  ideaId: string | null
  /** A thought that does not exist yet is written there under `#/ideas/new`. */
  composing: boolean
}

function readRoute(): Route {
  const path = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  const [tab, second] = path.split('/')
  if (tab === 'goals' || tab === 'fire') return { tab, ideaId: null, composing: false }
  if (tab === 'ideas' && second === COMPOSER_PATH) return { tab, ideaId: null, composing: true }
  if (tab === 'ideas' && second) {
    try {
      return { tab, ideaId: decodeURIComponent(second) || null, composing: false }
    } catch {
      return { tab, ideaId: second, composing: false }
    }
  }
  return { tab: 'ideas', ideaId: null, composing: false }
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(readRoute)
  const { tab, ideaId, composing } = route

  useEffect(() => {
    if (!window.location.hash) {
      const url = new URL(window.location.href)
      url.hash = '#/ideas'
      window.history.replaceState(null, '', url)
    }
    // The app restores the stream's own scroll position when a thought page
    // closes; the browser's late restore would land on top of it and win.
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
    const onChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  useEffect(() => {
    const definition = TABS.find((item) => item.key === tab)
    document.title = composing ? '拾焰 · 新念头' : definition?.title ?? '拾焰'
  }, [tab, composing])

  // Swapping the current history entry keeps the stack free of pages the
  // reader has already closed; a plain hash assignment would push a new one.
  const replaceHash = useCallback((hash: string) => {
    const url = new URL(window.location.href)
    url.hash = hash
    window.history.replaceState(null, '', url)
    setRoute(readRoute())
  }, [])

  const navigate = useCallback(
    (next: TabKey) => {
      if (next === tab) {
        if (ideaId || composing) replaceHash('/ideas')
        else scrollToTop()
        return
      }
      window.location.hash = `/${next}`
    },
    [tab, ideaId, composing, replaceHash],
  )

  // Opening a thought pushes one history entry, so the platform back gesture
  // returns to the list exactly as the page's own 完成 does.
  const openIdea = useCallback((id: string) => {
    window.location.hash = `/ideas/${encodeURIComponent(id)}`
  }, [])

  // Writing a new thought is a page, not a sheet, so it gets its own entry
  // too: back leaves the page without ever showing a dialog. The entry is
  // pushed and the route applied in the same task as the tap, so the focus
  // that raises the phone's keyboard still counts as the reader's gesture.
  const openComposer = useCallback(() => {
    if (window.location.hash === `#/ideas/${COMPOSER_PATH}`) return
    window.history.pushState(null, '', `#/ideas/${COMPOSER_PATH}`)
    setRoute(readRoute())
  }, [])

  // 完成 replaces the thought's entry with the list instead of stacking a
  // second one. Back then never lands on a page the reader just closed, and a
  // cold link still falls back to the list rather than leaving the app.
  const closeIdea = useCallback(() => replaceHash('/ideas'), [replaceHash])

  return { tab, ideaId, composing, navigate, openIdea, openComposer, closeIdea }
}
