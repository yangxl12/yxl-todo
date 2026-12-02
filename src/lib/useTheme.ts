import { useEffect, useLayoutEffect, useState } from 'react'
import type { ThemeMode } from './types'
import { rememberTheme } from './storage'

const DARK_QUERY = '(prefers-color-scheme: dark)'
const META_LIGHT = '#f3eee3'
const META_DARK = '#17150f'
const MATERIAL_KEY = 'shiyan:material'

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
    if (ready) applyTheme(resolvedDark)
  }, [ready, resolvedDark])

  useEffect(() => {
    if (ready) rememberTheme(mode)
  }, [mode, ready])

  return resolvedDark
}

export interface MaterialPreference {
  reduced: boolean
  change: (reduced: boolean) => void
}

export function useReducedTransparency(): MaterialPreference {
  const [reduced, setReduced] = useState(() => document.documentElement.dataset.material === 'solid')

  const change = (next: boolean) => {
    const { dataset } = document.documentElement
    if (next) dataset.material = 'solid'
    else delete dataset.material
    setReduced(next)

    try {
      if (next) localStorage.setItem(MATERIAL_KEY, 'solid')
      else localStorage.removeItem(MATERIAL_KEY)
    } catch {
      // The choice still applies for the rest of this page session.
    }
  }

  return { reduced, change }
}
