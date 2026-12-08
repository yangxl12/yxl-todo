import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AddButton } from '../../components/AddButton'
import { Button } from '../../components/Button'
import { ChoiceSheet } from '../../components/ChoiceSheet'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { IDEA_SORTS } from '../../lib/domains'
import { useApp } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import { useTrashAction } from '../../lib/useTrashAction'
import type { Idea, IdeaSort } from '../../lib/types'
import { IdeaCard } from './IdeaCard'
import { PAGE_SIZE, streamMemory } from './stream'

interface IdeasViewProps {
  onOpenIdea: (id: string) => void
  onCompose: () => void
}

export function IdeasView({ onOpenIdea, onCompose }: IdeasViewProps) {
  const { data, dispatch } = useApp()
  const [activeTag, setActiveTag] = useState<string | null>(() => streamMemory.activeTag)
  const [sortOpen, setSortOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(() => streamMemory.visibleCount)
  const [lastAddedId, setLastAddedId] = useState<string | null>(() => streamMemory.justAddedId)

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
    if (!lastAddedId) return
    const timer = window.setTimeout(() => {
      streamMemory.justAddedId = null
      setLastAddedId(null)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [lastAddedId])

  const currentSort = IDEA_SORTS.find((item) => item.value === data.prefs.ideaSort) ?? IDEA_SORTS[0]
  const shown = sortedIdeas.slice(0, visibleCount)

  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const deleteCard = useCallback(async (idea: Idea) => {
    const error = await moveToTrash({ kind: 'idea', id: idea.id })
    if (error) showToast(error, { tone: 'error' })
  }, [moveToTrash, showToast])

  return (
    <div className="ideas-view">
      <div className="section-heading">
        <h1>念头</h1>
        <div className="section-actions">
          {data.ideas.length > 0 ? (
            <button type="button" className="sort-trigger" onClick={() => setSortOpen(true)}
              aria-haspopup="dialog" aria-label={`排序方式：${currentSort.label}`} title={`排序方式：${currentSort.label}`}>
              <Icon name="sort" size={18} />
            </button>
          ) : null}
          <AddButton label="新增念头" onClick={onCompose} />
        </div>
      </div>
      <section className="ideas-stream" aria-label="念头列表">
        {allTags.length ? (
          <div className="filter-strip" aria-label="按标签筛选">
            <button
              type="button"
              className={activeTag === null ? 'filter-chip is-active' : 'filter-chip'}
              onClick={() => setActiveTag(null)}
              aria-pressed={activeTag === null}
            >
              全部
            </button>
            {allTags.map((tag) => (
              <button
                type="button"
                key={tag}
                className={activeTag === tag ? 'filter-chip is-active' : 'filter-chip'}
                onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                aria-pressed={activeTag === tag}
              >
                {tag}
              </button>
            ))}
          </div>
        ) : null}

        {!data.ideas.length ? (
          <EmptyState
            icon="notes"
            title="还没有念头"
            body="记下一个想法、问题或灵感。"
          />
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
            <div className="idea-grid">
              {shown.map((idea) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  isNew={idea.id === lastAddedId}
                  onOpen={onOpenIdea}
                  onDelete={deleteCard}
                />
              ))}
            </div>
            {sortedIdeas.length > shown.length ? (
              <div className="load-more">
                <Button
                  variant="ghost"
                  iconAfter="chevronDown"
                  onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                >
                  再看 {Math.min(PAGE_SIZE, sortedIdeas.length - shown.length)} 则念头
                </Button>
              </div>
            ) : null}

          </>
        )}
      </section>

      <ChoiceSheet<IdeaSort>
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        title="念头排序"
        titleId="idea-sort-title"
        options={IDEA_SORTS}
        value={data.prefs.ideaSort}
        onChange={(value) => dispatch({ type: 'prefs/update', patch: { ideaSort: value } })}
      />
    </div>
  )
}
