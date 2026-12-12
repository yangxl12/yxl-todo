import { useEffect, useLayoutEffect, useState } from 'react'
import type { ThemeMode } from './types'
import { rememberTheme } from './storage'

const DARK_QUERY = '(prefers-color-scheme: dark)'
const META_LIGHT = '#c9dcff'
const META_DARK = '#101a38'

function getSystemDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches
}

function applyTheme(dark: boolean): void {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  document
    .querySelector('#theme-color-meta')
    ?.setAttribute('content', dark ? META_DARK : META_LIGHT)
}

export function useTheme(mode: ThemeMode, ready: boolean) {
  const [systemDark, setSystemDark] = useState(getSystemDark)
  const resolvedDark = ready
    ? mode === 'dark' || (mode === 'system' && systemDark)
    : document.documentElement.dataset.theme === 'dark'

  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY)
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useLayoutEffect(() => {
    if (!ready) return
    const current = document.documentElement.dataset.theme === 'dark'
    if (current === resolvedDark || !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      applyTheme(resolvedDark)
      return
    }

    let cancelled = false
    const transition = document.startViewTransition(() => {
      if (!cancelled) applyTheme(resolvedDark)
    })
    return () => {
      cancelled = true
      transition.skipTransition()
    }
  }, [ready, resolvedDark])

  useEffect(() => {
    if (ready) rememberTheme(mode)
  }, [mode, ready])

  return resolvedDark
}
