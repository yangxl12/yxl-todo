import { useCalendarDay } from '../../lib/calendarDay'
import { memo } from 'react'
import { Icon } from '../../components/Icon'
import type { Idea } from '../../lib/types'
import { formatNoteTime } from '../../lib/date'
import { cx } from '../../lib/utils'
import { IdeaMarkdown } from './IdeaMarkdown'

interface IdeaCardProps {
  idea: Idea
  isNew: boolean
  onOpen: (ideaId: string) => void
  onOpenIntent: () => void
  onDelete: (idea: Idea) => void
  onCopy: (text: string) => void
}

export const IdeaCard = memo(function IdeaCard({
  idea,
  isNew,
  onOpen,
  onOpenIntent,
  onDelete,
  onCopy,
}: IdeaCardProps) {
  const edited = idea.updatedAt - idea.createdAt > 60_000

  const timestamp = edited ? idea.updatedAt : idea.createdAt
  const today = useCalendarDay()
  return (
    <article className={cx('idea-card', idea.pinned && 'is-pinned', isNew && 'is-new')}>
      <IdeaMarkdown text={idea.text} />
      <div className="idea-card-foot">
        <div className="idea-card-tags">
          {idea.pinned ? (
            <span className="pin-mark">
              <Icon name="pin" size={12} filled />
              已置顶
            </span>
          ) : null}
          {idea.tags.map((tag) => (
            <span className="tag-chip" key={tag}>
              {tag}
            </span>
          ))}
        </div>
        <div className="idea-card-actions">
          <div className="idea-card-meta">
            {edited ? <span className="edited-mark">更新</span> : null}
            <time dateTime={new Date(timestamp).toISOString()}>
              {formatNoteTime(timestamp, today)}
            </time>
          </div>
          <button
            type="button"
            className="idea-card-action idea-card-trash"
            aria-label={`删除念头：${idea.text.slice(0, 30)}`}
            title="删除这则念头"
            onClick={() => onDelete(idea)}
          >
            <Icon name="trash" size={17} />
          </button>
          <button
            type="button"
            className="idea-card-action idea-card-copy"
            aria-label={`复制念头：${idea.text.slice(0, 30)}`}
            title="复制这则念头"
            onClick={() => onCopy(idea.text)}
          >
            <Icon name="copy" size={17} />
          </button>
          <button
            type="button"
            className="idea-card-open"
            aria-label={`打开念头：${idea.text.slice(0, 40)}`}
            onClick={() => onOpen(idea.id)}
            onPointerEnter={onOpenIntent}
            onFocus={onOpenIntent}
          >
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
      </div>
    </article>
  )
})
