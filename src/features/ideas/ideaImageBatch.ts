import ImageWorker from './ideaImageWorker?worker&inline'
import { prepareIdeaImage } from './prepareIdeaImage'

function startWorker() {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined') return null
  try {
    return new ImageWorker()
  } catch {
    return null
  }
}

// One request at a time keeps decoded camera photos from accumulating on phones.
export class IdeaImageBatch {
  private worker = startWorker()
  private cancel?: () => void

  async prepare(file: File) {
    const worker = this.worker
    if (worker) {
      const result = await new Promise<string | null>((resolve, reject) => {
        this.cancel = reject
        const fallback = () => {
          worker.terminate()
          this.worker = null
          resolve(null)
        }
        worker.onmessage = ({ data }: MessageEvent<string | null>) => resolve(data)
        worker.onerror = event => {
          event.preventDefault()
          fallback()
        }
        worker.onmessageerror = fallback
        try {
          worker.postMessage(file)
        } catch {
          fallback()
        }
      })
      this.cancel = undefined
      if (result) return result
    }
    // Let the browser paint progress before a large decode on the main thread.
    if (document.visibilityState === 'visible') {
      await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
    }
    return prepareIdeaImage(file)
  }

  close() {
    this.worker?.terminate()
    this.worker = null
    this.cancel?.()
  }
}
