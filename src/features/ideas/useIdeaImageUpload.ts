import { useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useToast } from '../../components/Toast'
import { MAX_IDEA_IMAGES } from '../../lib/ideaImages'
import { prepareIdeaImage } from './prepareIdeaImage'

export function useIdeaImageUpload(images: string[], onChange: (images: string[]) => void) {
  const { showToast } = useToast()
  const [processing, setProcessing] = useState(false)
  const latest = useRef<{ images: string[]; onChange: typeof onChange } | null>(null)
  useLayoutEffect(() => {
    latest.current = { images, onChange }
    return () => { latest.current = null }
  }, [images, onChange])

  async function addFiles(files: File[]) {
    if (!files.length) return
    if (processing) return showToast('正在处理图片，请稍后再添加。')
    const limitMessage = `每则念头最多添加 ${MAX_IDEA_IMAGES} 张图片。`
    if (files.length + images.length > MAX_IDEA_IMAGES) return showToast(limitMessage, { tone: 'error' })

    setProcessing(true)
    const added: string[] = []
    let errorMessage = ''
    // Decode one photo at a time to keep memory use bounded on phones.
    for (const file of files) {
      try {
        added.push(await prepareIdeaImage(file))
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : '图片添加失败，请重试。'
      }
      if (!latest.current) return
    }
    setProcessing(false)
    const current = latest.current
    if (!current) return
    if (current.images.length + added.length > MAX_IDEA_IMAGES) return showToast(limitMessage, { tone: 'error' })
    if (added.length) current.onChange([...current.images, ...added])
    if (errorMessage) showToast(errorMessage, { tone: 'error' })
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
  return { addFiles, processing, transfer }
}
