import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadDraft } from '../../lib/draft'
import { ideaLabel } from '../../lib/ideaImages'
import { useApp } from '../../lib/store'
import type { createSearchIndex, SearchLimits, SearchPage, SearchRequest, SearchResponse, SearchSource } from './searchIndex'
import SearchWorker from './searchWorker?worker&inline'

interface SearchClient {
  query(source: SearchSource, term: string, limits: SearchLimits, receive: (page: SearchPage) => void): void
  close(): void
}

function createWorkerClient(onError: () => void): SearchClient {
  const worker = new SearchWorker()
  let currentData: SearchSource | undefined
  let nextId = 0
  let receive: ((page: SearchPage) => void) | undefined
  worker.onerror = (event) => {
    event.preventDefault()
    onError()
  }
  worker.onmessage = ({ data }: MessageEvent<SearchResponse>) => {
    if (data.id === nextId) receive?.(data.page)
  }
  const post = (request: SearchRequest) => worker.postMessage(request)
  return {
    query(source, query, limits, onResult) {
      if (source !== currentData) {
        post({ source })
        currentData = source
      }
      receive = onResult
      post({ id: ++nextId, query, limits })
    },
    close: () => worker.terminate(),
  }
}

export function useLibrarySearch(open: boolean, term: string, limits: SearchLimits) {
  const { data: { ideas, goals, fireCards, fireHidden } } = useApp()
  const draft = useMemo(() => open ? loadDraft() : null, [open])
  const source = useMemo(() => ({ ideas, goals, fireCards, fireHidden, draft }),
    [ideas, goals, fireCards, fireHidden, draft])
  const client = useRef<SearchClient | null>(null)
  const fallbackIndex = useRef<{ source: SearchSource; search: ReturnType<typeof createSearchIndex> }>(null)
  const [useWorker, setUseWorker] = useState(true)
  const [result, setResult] = useState<{ term: string; source: typeof source; page: SearchPage | null }>()
  const getPayload = useMemo(() => {
    let payload: Promise<SearchSource> | undefined
    return () => payload ??= import('../fire/fireLibrary').then(({ getFireLibrary }) => ({
      ideas: source.ideas.map(idea => ({ id: idea.id, text: ideaLabel(idea), tags: idea.tags })),
      goals: source.goals.map(({ id, title, why, tasks }) => ({
        id, title, why, tasks: tasks.map(({ id, title, priority }) => ({ id, title, priority })),
      })),
      draft: source.draft,
      fire: getFireLibrary(source.fireCards, source.fireHidden),
    }))
  }, [source])

  const releaseIndex = useCallback(() => {
    client.current?.close()
    client.current = null
    fallbackIndex.current = null
  }, [])

  // Keep quick reopens fast, but release the worker's full copy of the
  // library when its source changes or search has been closed for a minute.
  useEffect(() => releaseIndex, [releaseIndex, source])
  useEffect(() => {
    if (open || (!client.current && !fallbackIndex.current)) return
    const timer = window.setTimeout(releaseIndex, 60_000)
    return () => window.clearTimeout(timer)
  }, [open, releaseIndex])

  useEffect(() => {
    if (!open || !term) {
      setResult(undefined)
      return
    }
    let cancelled = false
    const receive = (page: SearchPage | null) => {
      if (!cancelled) setResult({ term, source, page })
    }
    const disableWorker = () => {
      releaseIndex()
      setUseWorker(false)
    }
    void getPayload().then(async (data) => {
      if (cancelled) return
      if (useWorker) {
        try {
          client.current ??= createWorkerClient(disableWorker)
          client.current.query(data, term, limits, receive)
          return
        } catch {
          disableWorker()
          return
        }
      }
      const { createSearchIndex } = await import('./searchIndex')
      if (cancelled) return
      if (fallbackIndex.current?.source !== data) {
        fallbackIndex.current = { source: data, search: createSearchIndex(data) }
      }
      receive(fallbackIndex.current.search(term, limits))
    }).catch(() => receive(null))
    return () => { cancelled = true }
  }, [open, term, limits, source, getPayload, useWorker, releaseIndex])

  return result?.term === term && result.source === source ? result.page : undefined
}
