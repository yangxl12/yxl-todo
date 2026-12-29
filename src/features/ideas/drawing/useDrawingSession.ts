import { useLayoutEffect, useRef, useState } from 'react'
import type { DrawingStroke } from '../../../lib/types'

export type SaveDrawing = (drawing: DrawingStroke[], previous: DrawingStroke[]) => 'saved' | 'empty' | 'conflict' | 'failed'

export function useDrawingSession(initial: DrawingStroke[] | undefined, save: SaveDrawing) {
  const current = useRef(initial ?? [])
  const saved = useRef(current.current)
  const onSave = useRef(save)
  const timer = useRef<number>(undefined)
  const [error, setError] = useState('')
  useLayoutEffect(() => { onSave.current = save })

  function flush() {
    clearTimeout(timer.current)
    if (saved.current === current.current) return 'saved'
    const result = onSave.current(current.current, saved.current)
    if (result === 'saved') saved.current = current.current
    setError(result === 'conflict' ? '另一页已修改画作，请先导出图片再退出。'
      : result === 'failed' ? '画作暂未保存，请稍后重试。' : '')
    return result
  }

  function edit(strokes: DrawingStroke[]) {
    current.current = strokes
    clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 600)
  }

  function discard() {
    clearTimeout(timer.current)
    current.current = saved.current
  }

  useLayoutEffect(() => {
    const hidden = () => { if (document.hidden) flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
  }, [])

  return { current, edit, flush, discard, error }
}
