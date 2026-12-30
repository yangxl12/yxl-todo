import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { CollectionActions } from '../../components/CollectionActions'
import { EmptyState } from '../../components/EmptyState'
import { PageFilter } from '../../components/PageFilter'
import { useToast } from '../../components/Toast'
import { jumpTo, scrollToTop } from '../../lib/utils'
import { writeClipboard } from '../../lib/clipboard'
import { IDEA_SORTS } from '../../lib/domains'
import { useApp } from '../../lib/store'
import { useProgressiveCount } from '../../lib/useProgressiveCount'
import { useTrashAction } from '../../lib/useTrashAction'
import type { Idea } from '../../lib/types'
import { ideaDate } from '../archive/archive'
import { IdeaCard } from './IdeaCard'
import { PAGE_SIZE, streamMemory, type IdeaFilter } from './stream'

interface IdeasViewProps {
  tags: [string, number][]
  filter: IdeaFilter
  onFilter: (filter: IdeaFilter) => void
  restoringScroll: boolean
  onOpenIdea: (id: string) => void
  onCompose: () => void
  onEditorIntent: () => void
}

export function IdeasView({
  tags, filter, onFilter, restoringScroll, onOpenIdea, onCompose, onEditorIntent,
}: IdeasViewProps) {
  const { data, dispatch } = useApp()
  const layout = data.prefs.ideaLayout ?? 'grid'
  const setLayout = (next: 'grid' | 'list') => {
    if (layout !== next) dispatch({ type: 'prefs/update', patch: { ideaLayout: next } })
  }
  const activeTag = filter?.type === 'tag' ? filter.value : null
  const [visibleCount, setVisibleCount] = useState(() => streamMemory.visibleCount)
  const [lastAddedId] = useState<string | null>(() => streamMemory.justAddedId)

  const setActiveTag = useCallback((tag: string | null) => {
    onFilter(tag === null ? null : { type: 'tag', value: tag })
  }, [onFilter])
  const toggleTag = useCallback((tag: string) => {
    setActiveTag(activeTag === tag ? null : tag)
    scrollToTop()
  }, [activeTag, setActiveTag])

  const sortedIdeas = useMemo(() => {
    const copy = filter ? data.ideas.filter(idea => filter.type === 'date'
      ? ideaDate(idea) === filter.value
      : idea.tags.includes(filter.value)) : [...data.ideas]
    copy.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
      if (a.pinned && b.pinned) {
        if ((b.pinnedAt ?? 0) !== (a.pinnedAt ?? 0)) {
          return (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)
        }
      }
      if (data.prefs.ideaSort === 'oldest') return a.createdAt - b.createdAt
      return b.updatedAt - a.updatedAt
    })
    return copy
  }, [filter, data.ideas, data.prefs.ideaSort])

  // Restored filters keep their own place in the stream; only a real change
  // starts the list over at the first page.
  const filtersReady = useRef(false)
  useEffect(() => {
    if (!filtersReady.current) {
      filtersReady.current = true
      return
    }
    setVisibleCount(PAGE_SIZE)
  }, [filter, data.prefs.ideaSort])

  useEffect(() => {
    streamMemory.visibleCount = visibleCount
  }, [visibleCount])

  useEffect(() => {
    if (filter && !sortedIdeas.length) onFilter(null)
  }, [filter, sortedIdeas.length, onFilter])

  useEffect(() => {
    // Only highlight a freshly written note on the first visit back.
    if (streamMemory.justAddedId === lastAddedId) streamMemory.justAddedId = null
  }, [lastAddedId])

  // Paint the first screenful before parsing the rest of the page. A scroll
  // restore needs its original list height in the first layout.
  const targetCount = Math.min(visibleCount, sortedIdeas.length)
  const renderedCount = useProgressiveCount(targetCount, 4, restoringScroll)
  const shown = sortedIdeas.slice(0, renderedCount)
  const remaining = sortedIdeas.length - shown.length
  const tagOptions = useMemo(() => [
    { value: null, label: '全部' }, ...tags.map(([tag]) => ({ value: tag, label: tag })),
  ], [tags])

  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const deleteCard = useCallback(async (idea: Idea) => {
    const error = await moveToTrash({ kind: 'idea', id: idea.id })
    if (error) showToast(error, { tone: 'error' })
  }, [moveToTrash, showToast])
  const copyCard = useCallback(async (text: string) => {
    if (await writeClipboard(text)) {
      showToast('已复制念头', { duration: 2000 })
    } else {
      showToast('复制没有成功，可以打开念头手动复制。', { tone: 'error' })
    }
  }, [showToast])

  return (
    <div className="ideas-view">
      <CollectionActions>
        {data.ideas.length > 1 && (
          <div className="idea-layout" role="group" aria-label="念头布局">
            <IconButton icon="grid" label="双列卡片" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} />
            <IconButton icon="list" label="单列列表" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} />
          </div>
        )}
        <PageFilter
          title="念头筛选"
          filter={{
            label: '按标签筛选',
            options: tagOptions,
            value: activeTag,
            onChange: setActiveTag,
          }}
          sort={{
            options: IDEA_SORTS,
            value: data.prefs.ideaSort,
            onChange: (value) => dispatch({ type: 'prefs/update', patch: { ideaSort: value } }),
          }}
        />
      </CollectionActions>
      <section className="ideas-stream" aria-label="念头列表">
        {filter && (
          <div className="idea-filter-summary">
            <span>{filter.type === 'date' ? filter.value : `# ${filter.value}`}</span>
            <span role="status">{sortedIdeas.length} 则念头</span>
            <IconButton icon="close" label="取消筛选" onClick={() => {
              onFilter(null)
              jumpTo(0)
            }} />
          </div>
        )}
        {!data.ideas.length ? (
          <EmptyState
            icon="notes"
            title="还没有念头"
            body="把一闪而过的灵感，留在这里。"
          >
            <Button variant="primary" icon="plus" onClick={onCompose}
              onPointerEnter={onEditorIntent} onFocus={onEditorIntent}>
              新增念头
            </Button>
          </EmptyState>
        ) : (
          <>
            <div className="idea-grid" data-layout={layout}>
              {shown.map((idea) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  isNew={idea.id === lastAddedId}
                  onTag={toggleTag}
                  activeTag={activeTag}
                  onOpen={onOpenIdea}
                  onOpenIntent={onEditorIntent}
                  onDelete={deleteCard}
                  onCopy={copyCard}
                />
              ))}
            </div>
            {remaining > 0 && renderedCount >= PAGE_SIZE ? (
              <div className="load-more">
                <Button
                  variant="ghost"
                  iconAfter="chevronDown"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  再看 {Math.min(PAGE_SIZE, remaining)} 则念头
                </Button>
              </div>
            ) : null}

          </>
        )}
      </section>
    </div>
  )
}
