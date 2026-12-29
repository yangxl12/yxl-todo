import { memo, useId, useState } from 'react'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import type { ImageProgress } from './useIdeaImageUpload'

interface IdeaImagesProps {
  images: string[]
  progress?: ImageProgress | null
  onRemove?: (index: number) => void
}

export const IdeaImages = memo(function IdeaImages({ images: saved, progress, onRemove }: IdeaImagesProps) {
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const images = progress ? [...saved, ...progress.previews] : saved
  const pending = progress ? progress.total - progress.current + 1 : 0
  const visible = onRemove ? images : images.slice(0, 3)
  const index = Math.min(selected, images.length - 1)
  const step = (offset: number) => setSelected((index + offset + images.length) % images.length)

  return (
    <div className="idea-images" role="group" aria-label={`念头配图，共 ${images.length} 张`}>
      {visible.map((src, i) => (
        <div key={i} className="idea-photo">
          <button type="button" className="idea-thumbnail" aria-haspopup="dialog"
            aria-label={`查看第 ${i + 1} 张图片`} onClick={() => { setSelected(i); setOpen(true) }}>
            <img src={src} loading="lazy" alt={`念头配图 ${i + 1}`} draggable={false} />
            {i === visible.length - 1 && images.length > visible.length && (
              <span className="tabular">+{images.length - visible.length}</span>
            )}
          </button>
          {onRemove && i < saved.length && <IconButton className="idea-photo-remove" icon="close" size={16}
            label={`移除第 ${i + 1} 张图片`} onClick={() => onRemove(i)} />}
        </div>
      ))}
      {Array.from({ length: pending }, (_, i) => (
        <div className="idea-photo idea-photo-pending" key={`pending-${i}`} aria-hidden="true">
          {i === 0 ? <span className="idea-photo-spinner" /> : <Icon name="image" size={22} />}
        </div>
      ))}
      <Modal open={open} labelledBy={titleId} onClose={() => setOpen(false)} panelClassName="idea-viewer">
        <div className="idea-viewer-content" onKeyDown={event => {
          if (event.key === 'ArrowLeft') step(-1)
          if (event.key === 'ArrowRight') step(1)
        }}>
          <IconButton icon="close" label="关闭图片预览" onClick={() => setOpen(false)} />
          <img src={images[index]} alt={`念头配图 ${index + 1}`} />
          <div className="idea-viewer-tools">
            {images.length > 1 && <IconButton icon="chevronLeft" label="上一张" onClick={() => step(-1)} />}
            <span id={titleId} className="tabular" aria-live="polite">
              <span className="sr-only">图片预览</span>{index + 1} / {images.length}
            </span>
            {images.length > 1 && <IconButton icon="chevronRight" label="下一张" onClick={() => step(1)} />}
          </div>
        </div>
      </Modal>
    </div>
  )
})
