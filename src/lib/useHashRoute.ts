import { useCallback, useEffect, useState } from 'react'

export type TabKey = 'ideas' | 'goals' | 'fire'

export const TABS: Array<{
  key: TabKey
  label: string
  english: string
  title: string
}> = [
  { key: 'ideas', label: '念头', english: 'THOUGHTS', title: '拾焰 · 念头' },
  { key: 'goals', label: '目标', english: 'MOMENTUM', title: '拾焰 · 目标' },
  { key: 'fire', label: '火种', english: 'KINDLING', title: '拾焰 · 火种' },
]

interface Route {
  tab: TabKey
  /** A thought has its own page under `#/ideas/<id>`. */
  ideaId: string | null
}

function readRoute(): Route {
  const path = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  const [tab, second] = path.split('/')
  if (tab === 'goals' || tab === 'fire') return { tab, ideaId: null }
  if (tab === 'ideas' && second) {
    try {
      return { tab, ideaId: decodeURIComponent(second) || null }
    } catch {
      return { tab, ideaId: second }
    }
  }
  return { tab: 'ideas', ideaId: null }
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(readRoute)
  const { tab, ideaId } = route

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
    document.title = definition?.title ?? '拾焰'
  }, [tab])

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
        if (ideaId) replaceHash('/ideas')
        else window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      window.location.hash = `/${next}`
    },
    [tab, ideaId, replaceHash],
  )

  // Opening a thought pushes one history entry, so the platform back gesture
  // returns to the list exactly as the page's own 完成 does.
  const openIdea = useCallback((id: string) => {
    window.location.hash = `/ideas/${encodeURIComponent(id)}`
  }, [])

  // 完成 replaces the thought's entry with the list instead of stacking a
  // second one. Back then never lands on a page the reader just closed, and a
  // cold link still falls back to the list rather than leaving the app.
  const closeIdea = useCallback(() => replaceHash('/ideas'), [replaceHash])

  return { tab, ideaId, navigate, openIdea, closeIdea }
}
