import { useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useToast } from '../../components/Toast'
import { MAX_IDEA_IMAGES } from '../../lib/ideaImages'
import { IdeaImageBatch } from './ideaImageBatch'

export interface ImageProgress {
  current: number
  total: number
  previews: string[]
}

export function useIdeaImageUpload(images: string[], onChange: (images: string[]) => void) {
  const { showToast } = useToast()
  const [progress, setProgress] = useState<ImageProgress | null>(null)
  const batch = useRef<IdeaImageBatch | null>(null)
  const latest = useRef<{ images: string[]; onChange: typeof onChange } | null>(null)
  useLayoutEffect(() => () => batch.current?.close(), [])
  useLayoutEffect(() => {
    latest.current = { images, onChange }
    return () => { latest.current = null }
  }, [images, onChange])

  async function addFiles(files: File[]) {
    if (!files.length) return
    if (batch.current) return showToast('正在处理图片，请稍后再添加。')
    const limitMessage = `每则念头最多添加 ${MAX_IDEA_IMAGES} 张图片。`
    if (files.length + images.length > MAX_IDEA_IMAGES) return showToast(limitMessage, { tone: 'error' })

    const processor = new IdeaImageBatch()
    batch.current = processor
    const added: string[] = []
    let errorMessage = ''
    try {
      for (const [index, file] of files.entries()) {
        // Preview each result, but write the edit journal only once for the batch.
        setProgress({ current: index + 1, total: files.length, previews: [...added] })
        try {
          added.push(await processor.prepare(file))
        } catch (error) {
          errorMessage = error instanceof Error ? error.message : '图片添加失败，请重试。'
        }
        if (!latest.current) return
      }
    } finally {
      processor.close()
      batch.current = null
      if (latest.current) setProgress(null)
    }
    const current = latest.current
    if (!current) return
    if (current.images.length + added.length > MAX_IDEA_IMAGES) return showToast(limitMessage, { tone: 'error' })
    if (added.length) current.onChange([...current.images, ...added])
    if (errorMessage) {
      const summary = added.length ? `已添加 ${added.length} 张，${files.length - added.length} 张未添加。` : ''
      showToast(summary + errorMessage, { tone: 'error' })
    }
  }

  const transfer = {
    onPasteCapture(event: ClipboardEvent) {
      if (!event.clipboardData.files.length) return
      event.preventDefault()
      event.stopPropagation()
      void addFiles([...event.clipboardData.files])
    },
    onDragOver(event: DragEvent) {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault()
    },
    onDropCapture(event: DragEvent) {
      if (!event.dataTransfer.files.length) return
      event.preventDefault()
      event.stopPropagation()
      void addFiles([...event.dataTransfer.files])
    },
  }
  return { addFiles, progress, transfer }
}
