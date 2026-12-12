import { CollectionHeader } from '../../components/CollectionHeader'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AddButton } from '../../components/AddButton'
import { BackToTop } from '../../components/BackToTop'
import { Button, IconButton } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { PageFilter } from '../../components/PageFilter'
import { useToast } from '../../components/Toast'
import { writeClipboard } from '../../lib/clipboard'
import { focusItem } from '../../lib/itemFocus'
import type { FireCard, FireChatSource } from '../../lib/types'
import type { ItemLocation } from '../../lib/useHashRoute'
import {
  FIRE_ITEMS,
  type FireItem,
  type FireMethod,
  type FireQuote,
} from './fireContent'
import { FireDeck, useDeckCursor } from './FireDeck'
import { FireEditorSheet } from './FireEditorSheet'
import { snapshotFireCard } from './fireChatSource'
import { getFireLibrary } from './fireLibrary'
import { REFERENCE_THEMES, type ReferenceTheme } from './fireReferences'
import { useApp } from '../../lib/store'
import { cx } from '../../lib/utils'

type FireFilter = 'all' | 'method' | 'quote' | 'saved' | ReferenceTheme

const FILTERS: Array<{ value: FireFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'method', label: '科学方法' },
  { value: 'quote', label: '燃句' },
  { value: 'saved', label: '收藏' },
  ...REFERENCE_THEMES.map((theme) => ({ value: theme, label: theme })),
]

function FireList<T extends FireItem>({ items, className, revealId, render }: {
  items: T[]
  className: string
  revealId?: string
  render: (item: T) => ReactNode
}) {
  const pageSize = 12
  const [limit, setLimit] = useState(pageSize)
  const visible = revealId ? Math.max(limit, items.findIndex((item) => item.id === revealId) + 1) : limit
  return (
    <>
      <div className={className}>{items.slice(0, visible).map(render)}</div>
      {items.length > visible && (
        <div className="load-more">
          <Button variant="ghost" iconAfter="chevronDown" onClick={() => setLimit(visible + pageSize)}>
            再看 {Math.min(items.length - visible, pageSize)} 张
          </Button>
        </div>
      )}
    </>
  )
}

function useFavorite(itemId: string) {
  const { data, dispatch } = useApp()
  const favorite = data.favorites.includes(itemId)
  const toggle = () => dispatch({ type: 'favorite/toggle', id: itemId })
  return { favorite, toggle }
}

function FavoriteButton({ itemId, label = '收藏' }: { itemId: string; label?: string }) {
  const { favorite, toggle } = useFavorite(itemId)
  return (
    <button
      type="button"
      className={cx('save-button', favorite && 'is-saved')}
      onClick={toggle}
      aria-pressed={favorite}
      aria-label={favorite ? '取消收藏' : label}
      title={favorite ? '取消收藏' : label}
    >
      <Icon name="bookmark" size={16} filled={favorite} />
    </button>
  )
}

/* The clipboard copy keeps the card's own wording: a quote keeps its
   attribution, a method keeps the one action it asks for. */
function emberText(item: FireItem): string {
  if (item.kind === 'quote') {
    return `${item.body}\n\n—— ${item.attribution}${item.source ? ` ${item.source}` : ''}`
  }
  const steps = item.steps?.map((step, index) => `${index + 1}. ${step}`).join('\n')
  return [
    item.title,
    item.summary,
    steps ? `怎么做\n${steps}` : '',
    item.practice ? `${steps ? '试一试\n' : '现在就做：'}${item.practice}` : '',
  ]
    .filter((part) => part.trim())
    .join('\n\n')
}

interface FireActions {
  onDelete: (item: FireItem) => void
  onChat: (source: FireChatSource) => void
}

function CardActions({ item, onDelete, onChat }: FireActions & { item: FireItem }) {
  const name = item.kind === 'method' ? item.title : item.body
  return (
    <>
      <button
        type="button"
        className="delete-button"
        onClick={() => onDelete(item)}
        aria-label={`删除「${name.slice(0, 20)}」`}
        title="删除这张卡"
      >
        <Icon name="trash" size={15} />
      </button>
      <IconButton
        className="fire-ai-button"
        icon="ai"
        size={16}
        label={`AI 解读「${name.slice(0, 20)}」`}
        title="用 AI 解读这张卡"
        onClick={() => onChat(snapshotFireCard(item))}
      />
    </>
  )
}

function CopyButton({ text, label = '复制这一焰' }: { text: string; label?: string }) {
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const copy = async () => {
    const done = await writeClipboard(text)
    if (!done) {
      showToast('复制没有成功，可以手动选中文字。', { tone: 'error' })
      return
    }
    setCopied(true)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setCopied(false)
      timer.current = null
    }, 1800)
  }

  return (
    <button
      type="button"
      className={cx('copy-button', copied && 'is-copied')}
      onClick={copy}
      aria-label={copied ? '已复制' : label}
      title={copied ? '已复制' : '复制'}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} />
      <span className="sr-only" aria-live="polite">
        {copied ? '已复制' : ''}
      </span>
    </button>
  )
}

function ScienceEvidence({ item }: { item: FireMethod }) {
  const hasEvidence = item.evidence.trim()
  const hasCitation = item.citation.trim() || item.sourceUrl
  if (!hasEvidence && !hasCitation) return null

  return (
    <div className="science-evidence">
      <p className="science-evidence-label">
        <Icon name="flask" size={13} />
        {item.steps ? '解读' : '研究依据'}
      </p>
      {hasEvidence ? <p>{item.evidence}</p> : null}
      {hasCitation ? (
        <p className="citation">
          {item.citation}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              {item.sourceLabel ?? '来源'}
              <Icon name="external" size={11} />
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  )
}

function HeroCard({
  item,
  count,
  children,
  ...actions
}: FireActions & {
  item: FireItem
  count: ReactNode
  children: ReactNode
}) {
  const isMethod = item.kind === 'method'
  return (
    <article className={cx('hero-card', isMethod ? 'method-hero' : 'quote-hero')}>
      <header className="hero-meta">
        <span className="hero-kind">
          <span className="hero-kind-icon">
            <Icon name={isMethod ? 'flask' : 'quote'} size={16} filled={!isMethod} />
          </span>
          {isMethod ? '科学方法' : '燃句'}
        </span>
        <span className="hero-theme">{item.theme}</span>
      </header>
      <div className="hero-content">{children}</div>
      <footer className="deck-foot">
        <div className="hero-actions">
          <CopyButton key={item.id} text={emberText(item)} label={isMethod ? '复制这个方法' : '复制这一焰'} />
          <FavoriteButton itemId={item.id} label={isMethod ? '收下这个方法' : '收下这一焰'} />
          <CardActions item={item} {...actions} />
        </div>
        {count}
      </footer>
    </article>
  )
}

function MethodHero({ item, count, ...actions }: FireActions & {
  item: FireMethod
  count: ReactNode
}) {
  return (
    <HeroCard item={item} count={count} {...actions}>
      <h2 className="method-hero-title">{item.title}</h2>
      {item.summary.trim() ? <p className="method-hero-summary">{item.summary}</p> : null}
      {item.practice.trim() ? (
        <div className="method-hero-practice">
          <span className="practice-label">
            <Icon name="bulb" size={12} />
            {item.steps ? '试一试' : '现在就做'}
          </span>
          <p>{item.practice}</p>
        </div>
      ) : null}
      <ScienceEvidence item={item} />
    </HeroCard>
  )
}

function QuoteNote({ note, label = '白话' }: { note: string; label?: string }) {
  return (
    <p className="quote-note">
      <span className="quote-note-tag">{label}</span>
      <span className="quote-note-text">{note}</span>
    </p>
  )
}

function QuoteHero({
  item,
  count,
  ...actions
}: FireActions & {
  item: FireQuote
  count: ReactNode
}) {
  const hasByline = Boolean(item.attribution.trim() || item.source.trim() || item.sourceUrl || item.translated)
  return (
    <HeroCard item={item} count={count} {...actions}>
      <blockquote className="quote-body">{item.body}</blockquote>
      {hasByline ? (
        <div className="quote-byline">
          {item.attribution.trim() ? <span className="quote-byline-author">{item.attribution}</span> : null}
          {item.source.trim() ? <cite>{item.source}</cite> : null}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="查看出处">
              <Icon name="external" size={13} />
            </a>
          ) : null}
          {item.translated ? <span>中文译文</span> : null}
        </div>
      ) : null}
      {item.note ? <QuoteNote note={item.note} label={item.excerpt ? '解读' : undefined} /> : null}
    </HeroCard>
  )
}

const MethodCard = memo(function MethodCard({
  item,
  ...actions
}: FireActions & {
  item: FireMethod
}) {
  return (
    <article className="fire-card method-card" id={`fire-${item.id}`} tabIndex={-1}>
      <div className="fire-card-top">
        <span className="theme-tag">{item.theme}</span>
        <FavoriteButton itemId={item.id} />
        <CardActions item={item} {...actions} />
      </div>
      {/* 标题说做什么，下面一句只说为什么，合成一块读，不再各说一遍。 */}
      <div className="fire-card-lead">
        <h3 className="fire-card-title">{item.title}</h3>
        {item.summary.trim() ? <p className="fire-card-summary">{item.summary}</p> : null}
      </div>
      {item.steps?.length ? (
        <div className="card-steps">
          <span className="practice-label">怎么做</span>
          <ol>
            {item.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
      ) : null}
      {item.practice.trim() ? (
        <div className="practice-box">
          <span className="practice-label">
            <Icon name="bulb" size={14} />
            {item.steps ? '试一试' : '现在就做'}
          </span>
          <p>{item.practice}</p>
        </div>
      ) : null}
      <ScienceEvidence item={item} />
    </article>
  )
})

const QuoteCard = memo(function QuoteCard({
  item,
  ...actions
}: FireActions & {
  item: FireQuote
}) {
  const hasFooter = Boolean(item.attribution.trim() || item.source.trim() || item.sourceUrl || item.translated)
  return (
    <article className="fire-card quote-card" id={`fire-${item.id}`} tabIndex={-1}>
      <div className="fire-card-top">
        <span className="theme-tag">{item.theme}</span>
        <FavoriteButton itemId={item.id} />
        <CardActions item={item} {...actions} />
      </div>
      {item.excerpt ? <h3 className="fire-card-title">{item.title}</h3> : null}
      <blockquote className="fire-quote">{item.body}</blockquote>
      {item.excerpt ? <QuoteNote note={item.excerpt} label="原文摘录" /> : null}
      {item.note ? <QuoteNote note={item.note} label={item.excerpt ? '解读' : undefined} /> : null}
      {item.practice ? <QuoteNote note={item.practice} label="试一试" /> : null}
      {hasFooter ? (
        <footer className="fire-quote-footer">
          {item.attribution.trim() ? <span className="quote-attribution">{item.attribution}</span> : null}
          {item.source.trim() ? <span className="quote-source">{item.source}</span> : null}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="查看出处">
              <Icon name="external" size={12} />
            </a>
          ) : null}
          {item.translated ? <span className="translation-mark">中文译文</span> : null}
        </footer>
      ) : null}
    </article>
  )
})

const BUILTIN_IDS = new Set(FIRE_ITEMS.map((item) => item.id))

export default function FireView({ item, onChat }: {
  item?: ItemLocation
  onChat: FireActions['onChat']
}) {
  const { data, dispatch } = useApp()
  const { showToast } = useToast()
  const [filter, setFilter] = useState<FireFilter>('all')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSession, setEditorSession] = useState(0)
  const [newCardId, setNewCardId] = useState<string | null>(null)

  const { methods, quotes } = useMemo(() => {
    const library = getFireLibrary(data.fireCards, data.fireHidden)
    return {
      methods: library.filter((item): item is FireMethod => item.kind === 'method'),
      quotes: library.filter((item): item is FireQuote => item.kind === 'quote'),
    }
  }, [data.fireCards, data.fireHidden])

  const methodIds = useMemo(() => methods.map((item) => item.id), [methods])
  const quoteIds = useMemo(() => quotes.map((item) => item.id), [quotes])
  const methodCursor = useDeckCursor('method', methodIds)
  const quoteCursor = useDeckCursor('quote', quoteIds)
  const method = methods[methodCursor.index]
  const quote = quotes[quoteCursor.index]

  const favoriteIds = useMemo(() => new Set(data.favorites), [data.favorites])
  const savedMethods = useMemo(
    () => methods.filter((item) => favoriteIds.has(item.id)),
    [favoriteIds, methods],
  )
  const savedQuotes = useMemo(
    () => quotes.filter((item) => favoriteIds.has(item.id)),
    [favoriteIds, quotes],
  )
  const selectedTheme = REFERENCE_THEMES.find((theme) => theme === filter)
  const showMethods = filter !== 'quote'
  const showQuotes = filter !== 'method'
  const savedTotal = savedMethods.length + savedQuotes.length
  const visibleMethodList = filter === 'saved' ? savedMethods
    : selectedTheme ? methods.filter((item) => item.theme === selectedTheme) : methods
  const visibleQuoteList = filter === 'saved' ? savedQuotes
    : selectedTheme ? quotes.filter((item) => item.theme === selectedTheme) : quotes
  const nothingSaved = filter === 'saved' && savedTotal === 0
  const nothingLeft = methods.length === 0 && quotes.length === 0
  const emptyTheme = selectedTheme && visibleMethodList.length === 0 && visibleQuoteList.length === 0
  const hiddenBuiltin = useMemo(
    () => data.fireHidden.filter((id) => BUILTIN_IDS.has(id)).length,
    [data.fireHidden],
  )
  const revealId = filter === 'all' ? item?.id : undefined

  useLayoutEffect(() => {
    if (!item) return
    setFilter('all')
    const frame = window.requestAnimationFrame(() => focusItem(`fire-${item.id}`))
    return () => window.cancelAnimationFrame(frame)
  }, [item])

  useEffect(() => {
    if (!newCardId) return
    // 新卡落在列表里之后再滚过去，等它真的mount完，位置才是准的。
    const timer = window.setTimeout(() => {
      document
        .getElementById(`fire-${newCardId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setNewCardId(null)
    }, 140)
    return () => window.clearTimeout(timer)
  }, [newCardId])

  const openEditor = () => {
    setEditorSession((session) => session + 1)
    setEditorOpen(true)
  }

  const deleteItem = useCallback(
    (item: FireItem) => {
      const custom = data.fireCards.find((card) => card.id === item.id)
      const name = item.kind === 'method' ? item.title : item.body
      const short = name.length > 14 ? `${name.slice(0, 14)}…` : name
      const done = custom
        ? dispatch({ type: 'fire/remove', id: custom.id })
        : dispatch({ type: 'fire/hide', id: item.id })
      if (!done) {
        showToast('现在还不能改动，稍后再试。', { tone: 'error' })
        return
      }
      showToast(`「${short}」已删掉`, {
        actionLabel: '撤回',
        duration: 7000,
        onAction: () => {
          const back = custom
            ? dispatch({ type: 'fire/add', card: custom })
            : dispatch({ type: 'fire/unhide', id: item.id })
          if (!back) showToast('撤回没有成功，再试一次。', { tone: 'error' })
        },
      })
    },
    [data.fireCards, dispatch, showToast],
  )

  const saveCard = (card: FireCard) => {
    if (!dispatch({ type: 'fire/add', card })) {
      showToast('卡片还没写进本地库，稍后再试。', { tone: 'error' })
      return
    }
    setEditorOpen(false)
    // 不管刚才停在哪个分类，都回到全部：新卡必须一眼能看见。
    setFilter('all')
    setNewCardId(card.id)
    showToast(card.kind === 'method' ? '方法卡已收进火种' : '燃句已收进火种')
  }

  return (
    <div className="fire-view">
      <CollectionHeader title="火种" count={(showMethods ? visibleMethodList.length : 0) + (showQuotes ? visibleQuoteList.length : 0)}>
        <PageFilter
          title="火种筛选"
          filter={{ options: FILTERS, value: filter, onChange: setFilter }}
        />
      </CollectionHeader>

      {filter === 'all' && !nothingLeft && <div className="fire-decks">
        {method ? (
          <FireDeck
            label="翻阅科学方法"
            tone="method"
            items={methods}
            index={methodCursor.index}
            onStep={methodCursor.step}
            announce={(item, at) => `第 ${at + 1} 条，共 ${methods.length} 条：${item.title}`}
          >
            {(item, count) => <MethodHero item={item} count={count} onDelete={deleteItem} onChat={onChat} />}
          </FireDeck>
        ) : null}

        {quote ? (
          <FireDeck
            label="翻阅燃句"
            tone="quote"
            items={quotes}
            index={quoteCursor.index}
            onStep={quoteCursor.step}
            announce={(item, at) => `第 ${at + 1} 条，共 ${quotes.length} 条：${item.body}`}
          >
            {(item, count) => <QuoteHero item={item} count={count} onDelete={deleteItem} onChat={onChat} />}
          </FireDeck>
        ) : null}
      </div>}

      {/* 空页里已经有一整块「全部放回」，这里不再重复一条。 */}
      {hiddenBuiltin && !nothingLeft ? (
        <p className="fire-restore">
          已移走 {hiddenBuiltin} 张内置卡。
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'fire/restoreHidden' })
              showToast('内置卡已全部放回')
            }}
          >
            全部放回
          </button>
        </p>
      ) : null}

      {nothingLeft ? (
        <EmptyState
          icon="spark"
          title="还没有火种"
          body="新增一条方法或燃句。"
        >
          {hiddenBuiltin ? (
            <Button
              variant="ghost"
              onClick={() => {
                dispatch({ type: 'fire/restoreHidden' })
                showToast('内置卡已全部放回')
              }}
            >
              全部放回
            </Button>
          ) : null}
        </EmptyState>
      ) : nothingSaved ? (
        <EmptyState
          icon="bookmark"
          title="还没有收藏"
          body="使用卡片上的收藏按钮保存方法或燃句。"
          compact
        >
          <Button variant="secondary" onClick={() => setFilter('all')}>
            查看全部火种
          </Button>
        </EmptyState>
      ) : emptyTheme ? (
        <EmptyState
          icon="spark"
          title={`「${selectedTheme}」暂无火种`}
          body="点击「全部放回」可以恢复移走的内置卡。"
          compact
        >
          <Button variant="secondary" onClick={() => setFilter('all')}>
            查看全部火种
          </Button>
        </EmptyState>
      ) : (
        <>
          {showMethods && visibleMethodList.length ? (
            <section className="fire-section" aria-labelledby="fire-methods-title">
              <div className="fire-section-head">
                <h2 id="fire-methods-title">科学方法</h2>
              </div>
              <FireList key={filter} className="fire-grid" items={visibleMethodList} revealId={revealId}
                render={(item) => <MethodCard key={item.id} item={item} onDelete={deleteItem} onChat={onChat} />}
              />
            </section>
          ) : null}

          {showQuotes && visibleQuoteList.length ? (
            <section className="fire-section" aria-labelledby="fire-quotes-title">
              <div className="fire-section-head">
                <h2 id="fire-quotes-title">燃句</h2>
              </div>
              <FireList key={filter} className="quote-grid" items={visibleQuoteList} revealId={revealId}
                render={(item) => <QuoteCard key={item.id} item={item} onDelete={deleteItem} onChat={onChat} />}
              />
            </section>
          ) : null}

        </>
      )}

      <FireEditorSheet
        key={`fire-editor-${editorSession}`}
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSave={saveCard}
      />

      <AddButton label="新增火种" onClick={openEditor} />
      <BackToTop />
    </div>
  )
}
