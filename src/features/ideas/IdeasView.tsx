import { CollectionHeader } from '../../components/CollectionHeader'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { PageFilter } from '../../components/PageFilter'
import { useToast } from '../../components/Toast'
import { scrollToTop } from '../../lib/utils'
import { writeClipboard } from '../../lib/clipboard'
import { IDEA_SORTS } from '../../lib/domains'
import { useApp } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import { useProgressiveCount } from '../../lib/useProgressiveCount'
import { useTrashAction } from '../../lib/useTrashAction'
import type { Idea } from '../../lib/types'
import { IdeaCard } from './IdeaCard'
import { PAGE_SIZE, streamMemory } from './stream'

interface IdeasViewProps {
  restoringScroll: boolean
  onOpenIdea: (id: string) => void
  onCompose: () => void
  onEditorIntent: () => void
}

export function IdeasView({ restoringScroll, onOpenIdea, onCompose, onEditorIntent }: IdeasViewProps) {
  const { data, dispatch } = useApp()
  const layout = data.prefs.ideaLayout ?? 'grid'
  const setLayout = (next: 'grid' | 'list') => {
    if (layout !== next) dispatch({ type: 'prefs/update', patch: { ideaLayout: next } })
  }
  const [activeTag, setActiveTag] = useState<string | null>(() => streamMemory.activeTag)
  const [visibleCount, setVisibleCount] = useState(() => streamMemory.visibleCount)
  const [lastAddedId] = useState<string | null>(() => streamMemory.justAddedId)

  const toggleTag = useCallback((tag: string) => {
    setActiveTag(current => current === tag ? null : tag)
    scrollToTop()
  }, [])
  const allTags = useMemo(() => collectTags(data.ideas), [data.ideas])

  const sortedIdeas = useMemo(() => {
    const copy = activeTag ? data.ideas.filter((idea) => idea.tags.includes(activeTag)) : [...data.ideas]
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
  }, [activeTag, data.ideas, data.prefs.ideaSort])

  // Restored filters keep their own place in the stream; only a real change
  // starts the list over at the first page.
  const filtersReady = useRef(false)
  useEffect(() => {
    if (!filtersReady.current) {
      filtersReady.current = true
      return
    }
    setVisibleCount(PAGE_SIZE)
  }, [activeTag, data.prefs.ideaSort])

  useEffect(() => {
    Object.assign(streamMemory, { activeTag, visibleCount })
  }, [activeTag, visibleCount])

  useEffect(() => {
    if (activeTag && !allTags.includes(activeTag)) setActiveTag(null)
  }, [activeTag, allTags])

  useEffect(() => {
    // Only highlight a freshly written note on the first visit back.
    if (streamMemory.justAddedId === lastAddedId) streamMemory.justAddedId = null
  }, [lastAddedId])

  // Paint the first screenful before parsing the rest of the page. A scroll
  // restore needs its original list height in the first layout.
  const targetCount = Math.min(visibleCount, sortedIdeas.length)
  const renderedCount = useProgressiveCount(targetCount, 8, restoringScroll)
  const shown = sortedIdeas.slice(0, renderedCount)
  const remaining = sortedIdeas.length - shown.length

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
      <CollectionHeader title="念头" count={sortedIdeas.length}>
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
            options: [{ value: null, label: '全部' }, ...allTags.map((tag) => ({ value: tag, label: tag }))],
            value: activeTag,
            onChange: setActiveTag,
          }}
          sort={{
            options: IDEA_SORTS,
            value: data.prefs.ideaSort,
            onChange: (value) => dispatch({ type: 'prefs/update', patch: { ideaSort: value } }),
          }}
        />
      </CollectionHeader>
      <section className="ideas-stream" aria-label="念头列表">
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
        ) : sortedIdeas.length === 0 ? (
          <EmptyState
            icon="tag"
            title="此标签下没有念头"
            body="清除标签筛选，查看全部念头。"
            compact
          >
            <Button variant="secondary" onClick={() => setActiveTag(null)}>
              清除筛选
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
