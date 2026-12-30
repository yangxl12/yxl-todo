import { lazy, memo, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../components/Icon'
import { useCalendarDay } from '../../lib/calendarDay'
import { formatNoteTime, formatRecordTime } from '../../lib/date'
import { ideaLabel } from '../../lib/ideaImages'
import type { Idea } from '../../lib/types'
import { cx } from '../../lib/utils'
import { plainParagraph, previewSource } from './ideaPreview'
import { IdeaImages } from './IdeaImages'
import { DrawingPreview } from './drawing/DrawingPreview'

const IdeaMarkdown = lazy(() => import('./IdeaMarkdown'))

interface IdeaCardProps {
  idea: Idea
  isNew: boolean
  activeTag: string | null
  onTag: (tag: string) => void
  onOpen: (ideaId: string) => void
  onOpenIntent: () => void
  onDelete: (idea: Idea) => void
  onCopy: (text: string) => void
}

export const IdeaCard = memo(function IdeaCard({
  idea, isNew, activeTag, onTag, onOpen, onOpenIntent, onDelete, onCopy,
}: IdeaCardProps) {
  const edited = idea.updatedAt - idea.createdAt > 60_000
  const label = ideaLabel(idea)
  const timestamp = edited ? idea.updatedAt : idea.createdAt
  const today = useCalendarDay()
  const preview = useRef<HTMLDivElement>(null)
  const hasText = Boolean(idea.text.trim())
  const text = useMemo(() => previewSource(idea.text), [idea.text])
  const shortened = text.length < idea.text.length
  const [overflow, setOverflow] = useState(false)
  const clipped = hasText && (shortened || overflow)

  // Measure the full Markdown block, including images that may load later.
  useEffect(() => {
    const container = preview.current
    if (shortened || !container?.firstElementChild) return
    const observer = new ResizeObserver(() => setOverflow(container.scrollHeight > container.clientHeight + 1))
    observer.observe(container.firstElementChild)
    return () => observer.disconnect()
  }, [shortened, text])

  return (
    <article className={cx('idea-card', idea.pinned && 'is-pinned', isNew && 'is-new')}>
      <div className="idea-card-meta">
        {idea.pinned && <span className="pin-mark"><Icon name="pin" size={15} filled />已置顶</span>}
        <time dateTime={new Date(timestamp).toISOString()} title={formatRecordTime(timestamp)}>
          {formatNoteTime(timestamp, today)}{edited ? ' 更新' : ''}
        </time>
      </div>
      <div className="idea-card-content">
        {hasText && (
          <div ref={preview} className={cx('idea-preview', clipped && 'is-clipped')}>
            {plainParagraph.test(text)
              ? <div className="idea-card-text idea-markdown prose"><p>{text.trimEnd()}</p></div>
              : <IdeaMarkdown text={text} />}
          </div>
        )}
        {!!idea.drawing?.length && <DrawingPreview drawing={idea.drawing} />}
        {!!idea.images?.length && <IdeaImages images={idea.images} />}
      </div>
      <div className="idea-card-foot">
        {idea.tags.length > 0 && <CardTags tags={idea.tags} activeTag={activeTag} onTag={onTag} />}
        <div className="idea-card-actions">
          <button type="button" className="idea-card-action idea-card-trash"
            aria-label={`删除念头：${label.slice(0, 30)}`} title="删除这则念头" onClick={() => onDelete(idea)}>
            <Icon name="trash" size={17} />
          </button>
          {hasText && <button type="button" className="idea-card-action idea-card-copy"
            aria-label={`复制念头：${idea.text.slice(0, 30)}`} title="复制这则念头" onClick={() => onCopy(idea.text)}>
            <Icon name="copy" size={17} />
          </button>}
          <button type="button" className="idea-card-open" aria-label={`打开念头：${label.slice(0, 40)}${clipped ? ' · 全文' : ''}`}
            onClick={() => onOpen(idea.id)} onPointerEnter={onOpenIntent} onFocus={onOpenIntent}>
            {clipped && <span>全文</span>}<Icon name="chevronRight" size={17} />
          </button>
        </div>
      </div>
    </article>
  )
})

const VISIBLE_TAGS = 3

function CardTags({ tags, activeTag, onTag }: Pick<IdeaCardProps, 'activeTag' | 'onTag'> & { tags: string[] }) {
  const [expanded, setExpanded] = useState(false)
  const overflow = tags.length - VISIBLE_TAGS
  const visible = tags.slice(0, expanded ? tags.length : VISIBLE_TAGS)
  if (!expanded && activeTag && tags.indexOf(activeTag) >= VISIBLE_TAGS) visible[VISIBLE_TAGS - 1] = activeTag

  return (
    <div className={cx('idea-card-tags', expanded && 'is-expanded')}>
      {visible.map(tag => (
        <button type="button" key={tag} className="tag-chip" aria-pressed={tag === activeTag}
          title={tag === activeTag ? '清除标签筛选' : `只看「${tag}」`} onClick={() => onTag(tag)}>
          <span aria-hidden="true">#</span><span className="tag-name">{tag}</span>
        </button>
      ))}
      {overflow > 0 && (
        <button type="button" className="tag-chip more-tags" aria-expanded={expanded}
          aria-label={expanded ? '收起标签' : `展开其余 ${overflow} 个标签`} onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起' : `+${overflow}`}
        </button>
      )}
    </div>
  )
}
