import { memo, useEffect, useMemo, useState } from 'react'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { MoreRows, ROWS_PER_PAGE } from '../../components/MoreRows'
import { ideaLabel } from '../../lib/ideaImages'
import type { Idea } from '../../lib/types'
import { archiveMonths, archiveSummary, ideaDate, monthLabel } from './archive'
import { TagCloud, type TagCloudProps } from './TagCloud'

interface ArchiveViewProps extends TagCloudProps {
  ideas: Idea[]
  restoringScroll: boolean
  onOpenIdea: (id: string) => void
  onEditorIntent: () => void
}

// The first layout after closing a note must include its old scroll position.
let previousLimit = ROWS_PER_PAGE

const ArchiveRow = memo(function ArchiveRow({ idea, onOpenIdea, onEditorIntent }:
  Pick<ArchiveViewProps, 'onOpenIdea' | 'onEditorIntent'> & { idea: Idea }) {
  const date = ideaDate(idea)
  return (
    <button type="button" className="archive-row" onClick={() => onOpenIdea(idea.id)}
      onPointerEnter={onEditorIntent} onFocus={onEditorIntent}>
      <time dateTime={date}>{date.slice(5)}</time>
      <span>{archiveSummary(ideaLabel(idea))}</span>
      {idea.pinned && <Icon name="pin" size={15} filled aria-hidden={false} role="img" aria-label="已置顶" />}
      <Icon name="chevronRight" size={16} />
    </button>
  )
})

export function ArchiveView({ ideas, tags, onTag, onOpenIdea, onEditorIntent, restoringScroll }: ArchiveViewProps) {
  const [limit, setLimit] = useState(() => restoringScroll ? previousLimit : ROWS_PER_PAGE)
  useEffect(() => { previousLimit = limit }, [limit])
  const groups = useMemo(() => archiveMonths(ideas), [ideas])
  const visible = useMemo(() => {
    const months: typeof groups = []
    let remaining = limit
    for (const [month, entries] of groups) {
      months.push([month, entries.slice(0, remaining)])
      remaining -= entries.length
      if (remaining <= 0) break
    }
    return months
  }, [groups, limit])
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
      {visible.map(([month, entries]) => (
        <section key={month} className="archive-month">
          <h2>{monthLabel(month)}</h2>
          {entries.map(idea => (
            <ArchiveRow key={idea.id} idea={idea} onOpenIdea={onOpenIdea} onEditorIntent={onEditorIntent} />
          ))}
        </section>
      ))}
      <MoreRows limit={limit} total={ideas.length} onLimit={setLimit} />
    </div>
  )
}
