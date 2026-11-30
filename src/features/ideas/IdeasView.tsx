import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton } from '../../components/Button'
import { ChoiceSheet } from '../../components/ChoiceSheet'
import { EmptyState } from '../../components/EmptyState'
import { Fab } from '../../components/Fab'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { IDEA_SORTS } from '../../lib/domains'
import { useApp } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import { useTopbarSlot } from '../../lib/topbar'
import { useTrashAction } from '../../lib/useTrashAction'
import type { Idea, IdeaSort } from '../../lib/types'
import { IdeaCard } from './IdeaCard'
import { IdeaSheet } from './IdeaSheet'

const PAGE_SIZE = 30

interface StreamMemory {
  query: string
  searchOpen: boolean
  activeTag: string | null
  visibleCount: number
}

// Opening a thought swaps this view for its page. The search that found the
// thought, the tag that narrowed the stream and how far it had been unfolded
// are still the reader's context, so they come back with the list.
let streamMemory: StreamMemory = {
  query: '',
  searchOpen: false,
  activeTag: null,
  visibleCount: PAGE_SIZE,
}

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
}

export function IdeasView({ onOpenIdea }: IdeasViewProps) {
  const { data, dispatch } = useApp()
  const topbarSlot = useTopbarSlot()
  const [query, setQuery] = useState(() => streamMemory.query)
  const [searchOpen, setSearchOpen] = useState(() => streamMemory.searchOpen)
  const [activeTag, setActiveTag] = useState<string | null>(() => streamMemory.activeTag)
  const [sortOpen, setSortOpen] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(() => streamMemory.visibleCount)
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  // A blur can fold an empty search away just before the toolbar button's
  // click lands. Remember whether the search was open when the press started,
  // so the button closes instead of immediately reopening it.
  const searchOpenRef = useRef(searchOpen)
  const searchPressedOpenRef = useRef(false)
  const focusSearchRef = useRef(false)
  searchOpenRef.current = searchOpen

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
    streamMemory = { query, searchOpen, activeTag, visibleCount }
  }, [query, searchOpen, activeTag, visibleCount])

  // Restoring a search must not steal focus (or raise a phone keyboard) on
  // the way back from a thought; only a press on the search button may.
  useEffect(() => {
    if (!searchOpen || !focusSearchRef.current) return
    focusSearchRef.current = false
    searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    if (activeTag && !allTags.includes(activeTag)) setActiveTag(null)
  }, [activeTag, allTags])

  useEffect(() => {
    if (!lastAddedId) return
    const timer = window.setTimeout(() => setLastAddedId(null), 1200)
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
    setSearchOpen(false)
  }

  const openComposer = () => setComposerOpen(true)

  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  const handleSaved = (id: string) => {
    setLastAddedId(id)
    setQuery('')
    setSearchOpen(false)
    setActiveTag(null)
    setVisibleCount(PAGE_SIZE)
    setComposerOpen(false)
  }

  return (
    <div className="ideas-view">
      <h1 className="sr-only">念头</h1>

      {topbarSlot
        ? createPortal(
            <>
              <button
                type="button"
                className="sort-trigger"
                onClick={() => setSortOpen(true)}
                aria-label={`排序方式：${currentSort.label}`}
                title={`排序方式：${currentSort.label}`}
              >
                <Icon name="sort" size={15} />
                <span>{currentSort.label}</span>
              </button>
              <IconButton
                label={searchOpen ? '收起搜索' : '搜索念头'}
                icon="search"
                onPointerDown={(event) => {
                  event.preventDefault()
                  searchPressedOpenRef.current = searchOpenRef.current
                }}
                onClick={() => {
                  const wasOpen = searchPressedOpenRef.current
                  searchPressedOpenRef.current = false
                  // The blur that this same press caused already dismissed it.
                  if (wasOpen && !searchOpen) return
                  if (searchOpen) closeSearch()
                  else {
                    focusSearchRef.current = true
                    setSearchOpen(true)
                  }
                }}
                className={searchOpen ? 'is-active' : undefined}
              />
            </>,
            topbarSlot,
          )
        : null}

      <section className="ideas-stream" aria-label="念头列表">
        {searchOpen ? (
          <div className="search-bar">
            <Icon name="search" size={17} />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeSearch()
              }}
              onBlur={() => {
                // An empty search that loses focus folds away; a search with
                // words stays, because its results are still in use.
                if (!query.trim()) closeSearch()
              }}
              placeholder="搜念头或标签…"
              aria-label="搜索念头或标签"
            />
            {query ? (
              <IconButton
                label="清空搜索"
                icon="close"
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => {
                  setQuery('')
                  if (document.activeElement !== searchInputRef.current) setSearchOpen(false)
                }}
              />
            ) : null}
          </div>
        ) : null}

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
            mark="白"
            title="纸上还空着"
            body="第一念不必完整。一句疑惑、一个想试的方向，先让它落下来。"
          >
            <Button variant="secondary" icon="feather" onClick={openComposer}>
              写下第一念
            </Button>
          </EmptyState>
        ) : sortedIdeas.length === 0 ? (
          <EmptyState
            mark="找"
            title="这里没有那一念"
            body="换个词，或把标签放下。你已经写下的，都还在。"
            compact
          >
            <Button variant="secondary" onClick={clearFilters}>
              清除筛选
            </Button>
          </EmptyState>
        ) : (
          <>
            <div className="idea-grid">
              {shown.map((idea, index) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  index={index}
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

      <Fab label="新增念头" onClick={openComposer} />

      <IdeaSheet
        open={composerOpen}
        allTags={allTags}
        onClose={() => setComposerOpen(false)}
        onCreated={handleSaved}
        onReopen={openComposer}
      />

      <ChoiceSheet<IdeaSort>
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        title="念头怎么排"
        subtitle="顺序也是整理"
        titleId="idea-sort-title"
        options={IDEA_SORTS}
        value={data.prefs.ideaSort}
        onChange={(value) => dispatch({ type: 'prefs/update', patch: { ideaSort: value } })}
      />
    </div>
  )
}
