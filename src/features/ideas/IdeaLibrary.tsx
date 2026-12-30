import { useCallback, useMemo, useState } from 'react'
import { useApp } from '../../lib/store'
import { tagCounts } from '../../lib/tags'
import { jumpTo } from '../../lib/utils'
import { ArchiveView } from '../archive/ArchiveView'
import { IdeaCalendar } from '../archive/IdeaCalendar'
import { TagPanel } from '../archive/TagCloud'
import type { useBrowsePanel } from '../archive/useBrowsePanel'
import { IdeasView } from './IdeasView'
import { PAGE_SIZE, streamMemory, type IdeaFilter } from './stream'

interface IdeaLibraryProps {
  archive: boolean
  browse: ReturnType<typeof useBrowsePanel>
  onShowIdeas: () => void
  restoringScroll: boolean
  onOpenIdea: (id: string) => void
  onCompose: () => void
  onEditorIntent: () => void
}

export function IdeaLibrary({ archive, browse, onShowIdeas, ...actions }: IdeaLibraryProps) {
  const { data } = useApp()
  const tags = useMemo(() => tagCounts(data.ideas), [data.ideas])
  const [filter, setFilter] = useState(() => streamMemory.filter)
  const selected = archive ? null : filter

  const applyFilter = useCallback((next: IdeaFilter) => {
    streamMemory.filter = next
    streamMemory.visibleCount = PAGE_SIZE
    setFilter(next)
  }, [])

  const browseBy = (type: 'date' | 'tag', value: string) => {
    applyFilter(selected?.type === type && selected.value === value ? null : { type, value })
    if (browse.overlay) browse.close()
    if (archive) onShowIdeas()
    else jumpTo(0)
  }
  const onTag = (tag: string) => browseBy('tag', tag)

  return (
    <>
      {browse.open && (
        <aside className="idea-browse" id="idea-browse" aria-label="日历和标签">
          {browse.overlay && (
            <button type="button" className="browse-backdrop" aria-label="收起日历和标签" onClick={browse.close} />
          )}
          <IdeaCalendar ideas={data.ideas} selected={selected?.type === 'date' ? selected.value : undefined}
            onDate={date => browseBy('date', date)} />
          {tags.length > 0 && (
            <TagPanel tags={tags} selected={selected?.type === 'tag' ? selected.value : undefined} onTag={onTag} />
          )}
        </aside>
      )}
      <div className="idea-library" inert={browse.overlay}>
        {archive ? (
          <ArchiveView ideas={data.ideas} tags={tags} onTag={onTag}
            restoringScroll={actions.restoringScroll}
            onOpenIdea={actions.onOpenIdea} onEditorIntent={actions.onEditorIntent} />
        ) : (
          <IdeasView {...actions} tags={tags} filter={filter} onFilter={applyFilter} />
        )}
      </div>
    </>
  )
}
