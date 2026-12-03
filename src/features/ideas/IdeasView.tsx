import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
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

function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase('zh-CN')
}

// Ideas are immutable snapshots, so a lowered search blob only has to be built
// once per idea no matter how many keystrokes filter over it.
const searchBlobs = new WeakMap<Idea, string>()

function ideaSearchBlob(idea: Idea): string {
  let blob = searchBlobs.get(idea)
  if (blob === undefined) {
    blob = `${idea.text}\n${idea.tags.join('\n')}`.toLocaleLowerCase('zh-CN')
    searchBlobs.set(idea, blob)
  }
  return blob
}

interface IdeasViewProps {
  onOpenIdea: (id: string) => void
  onCompose: () => void
}

export function IdeasView({ onOpenIdea, onCompose }: IdeasViewProps) {
  const { data, dispatch } = useApp()
  const [query, setQuery] = useState(() => streamMemory.query)
  const [activeTag, setActiveTag] = useState<string | null>(() => streamMemory.activeTag)
  const [sortOpen, setSortOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(() => streamMemory.visibleCount)
  const [lastAddedId, setLastAddedId] = useState<string | null>(() => streamMemory.justAddedId)

  const allTags = useMemo(() => collectTags(data.ideas), [data.ideas])

  const filteredIdeas = useMemo(() => {
    const needle = normalizeSearch(query)
    return data.ideas.filter((idea) => {
      if (activeTag && !idea.tags.includes(activeTag)) return false
      if (!needle) return true
      return ideaSearchBlob(idea).includes(needle)
    })
  }, [activeTag, data.ideas, query])

  const sortedIdeas = useMemo(() => {
    const copy = [...filteredIdeas]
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
  }, [data.prefs.ideaSort, filteredIdeas])

  // Restored filters keep their own place in the stream; only a real change
  // starts the list over at the first page.
  const filtersReady = useRef(false)
  useEffect(() => {
    if (!filtersReady.current) {
      filtersReady.current = true
      return
    }
    setVisibleCount(PAGE_SIZE)
  }, [query, activeTag, data.prefs.ideaSort])

  useEffect(() => {
    Object.assign(streamMemory, { query, activeTag, visibleCount })
  }, [query, activeTag, visibleCount])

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
  const hasFilters = Boolean(query || activeTag)

  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const deleteCard = useCallback(async (idea: Idea) => {
    const error = await moveToTrash({ kind: 'idea', id: idea.id })
    if (error) showToast(error, { tone: 'error' })
  }, [moveToTrash, showToast])

  const clearFilters = () => {
    setQuery('')
    setActiveTag(null)
  }

  return (
    <div className="ideas-view">
      <div className="page-intro">
        <h1 className="page-heading">念头</h1>
        <p className="page-summary">共 {data.ideas.length} 则念头</p>
      </div>

      <button type="button" className="capture-card" onClick={onCompose}>
        <span className="capture-icon"><Icon name="notes" size={24} /></span>
        <span>新增念头</span>
        <span className="capture-plus"><Icon name="plus" size={22} /></span>
      </button>

      <section className="ideas-stream" aria-label="念头列表">
        <div className="stream-controls">
          <div className="search-bar">
            <Icon name="search" size={19} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  setQuery('')
                }
              }}
              placeholder="搜索念头或标签"
              aria-label="搜索念头或标签"
            />
            {query ? (
              <IconButton
                label="清空搜索"
                icon="close"
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => setQuery('')}
              />
            ) : null}
          </div>
          <button
            type="button"
            className="sort-trigger"
            onClick={() => setSortOpen(true)}
            aria-label={'排序方式：' + currentSort.label}
            title={'排序方式：' + currentSort.label}
          >
            <Icon name="sort" size={18} />
            <span>{currentSort.label}</span>
          </button>
        </div>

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
            body="记录一个想法、问题或灵感。"
          />
        ) : sortedIdeas.length === 0 ? (
          <EmptyState
            icon="search"
            title="没有符合条件的念头"
            body="试试其他关键词或清除筛选。"
            compact
          >
            <Button variant="secondary" onClick={clearFilters}>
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
                  再看 {sortedIdeas.length - shown.length} 念
                </Button>
              </div>
            ) : null}
            {hasFilters ? (
              <button type="button" className="filter-clear-under" onClick={clearFilters}>
                清除筛选
              </button>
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
