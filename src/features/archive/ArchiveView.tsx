import { useMemo } from 'react'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { ideaLabel } from '../../lib/ideaImages'
import type { Idea } from '../../lib/types'
import { archiveMonths, archiveSummary, ideaDate, monthLabel } from './archive'
import { TagCloud, type TagCloudProps } from './TagCloud'

interface ArchiveViewProps extends TagCloudProps {
  ideas: Idea[]
  onOpenIdea: (id: string) => void
  onEditorIntent: () => void
}

export function ArchiveView({ ideas, tags, onTag, onOpenIdea, onEditorIntent }: ArchiveViewProps) {
  const groups = useMemo(() => archiveMonths(ideas), [ideas])
  return (
    <div className="idea-archive">
      <header className="archive-heading">
        <div>
          <h1><Icon name="archive" size={22} />归档</h1>
          <span>共 {ideas.length} 则念头</span>
        </div>
        {tags.length > 0 && <TagCloud tags={tags} onTag={onTag} />}
      </header>
      {!groups.length && (
        <EmptyState compact icon="notes" title="还没有念头" body="写下第一则念头，就能在这里按月回看。" />
      )}
      {groups.map(([month, entries]) => (
        <section key={month} className="archive-month">
          <h2>{monthLabel(month)}</h2>
          {entries.map(idea => {
            const date = ideaDate(idea)
            return (
              <button type="button" key={idea.id} className="archive-row" onClick={() => onOpenIdea(idea.id)}
                onPointerEnter={onEditorIntent} onFocus={onEditorIntent}>
                <time dateTime={date}>{date.slice(5)}</time>
                <span>{archiveSummary(ideaLabel(idea))}</span>
                {idea.pinned && <Icon name="pin" size={15} filled aria-hidden={false} role="img" aria-label="已置顶" />}
                <Icon name="chevronRight" size={16} />
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}
