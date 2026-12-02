import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BackToTop } from '../../components/BackToTop'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { writeClipboard } from '../../lib/clipboard'
import { FIRE_ITEMS, type FireItem, type FireMethod, type FireQuote } from './fireContent'
import { FireDeck, useDeckCursor } from './FireDeck'
import { useApp } from '../../lib/store'
import { cx } from '../../lib/utils'

type FireFilter = 'all' | 'method' | 'quote' | 'saved'

const FILTERS: Array<{ value: FireFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'method', label: '科学方法' },
  { value: 'quote', label: '燃句' },
  { value: 'saved', label: '我的收藏' },
]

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

function TypeBadge({ kind }: { kind: FireItem['kind'] }) {
  return (
    <span className={cx('fire-type', `fire-type-${kind}`)}>
      <Icon name={kind === 'method' ? 'flask' : 'quote'} size={12} filled={kind === 'quote'} />
      {kind === 'method' ? '有据可循' : '一句力量'}
    </span>
  )
}

/* The clipboard copy keeps the card's own wording: a quote keeps its
   attribution, a method keeps the one action it asks for. */
function emberText(item: FireItem): string {
  if (item.kind === 'quote') {
    return `${item.body}\n\n—— ${item.attribution}${item.source ? ` ${item.source}` : ''}`
  }
  return `${item.title}\n\n${item.summary}\n\n现在就做：${item.practice}`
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

function ScienceDetails({ item }: { item: FireMethod }) {
  return (
    <details className="science-details">
      <summary>
        <span>
          <Icon name="flask" size={13} />
          研究依据
        </span>
        <span className="details-action">
          <Icon name="chevronDown" size={14} className="chevron" />
        </span>
      </summary>
      <div className="science-details-body">
        <p>{item.evidence}</p>
        <p className="citation">
          {item.citation}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              {item.sourceLabel ?? '来源'}
              <Icon name="external" size={11} />
            </a>
          ) : null}
        </p>
      </div>
    </details>
  )
}

/* The method card is the same plate as the quote below it, cut differently:
   brass instead of vermilion, crop marks instead of rings, and the one step it
   asks for sits in its own compartment. Same family, different job. */
function MethodHero({ item, nav }: { item: FireMethod; nav: ReactNode }) {
  return (
    <article className="hero-card method-hero">
      <span className="hero-crop" aria-hidden="true" />
      <span className="method-watermark" aria-hidden="true">
        法
      </span>
      <div className="hero-meta">
        <TypeBadge kind="method" />
        <span className="theme-tag">{item.theme}</span>
        <div className="hero-actions">
          <CopyButton key={item.id} text={emberText(item)} label="复制这个方法" />
          <FavoriteButton itemId={item.id} label="收下这个方法" />
        </div>
      </div>

      <h2 className="method-hero-title">{item.title}</h2>
      <p className="method-hero-summary">{item.summary}</p>

      <div className="method-hero-practice">
        <span className="practice-label">
          <Icon name="bulb" size={12} />
          现在就做
        </span>
        <p>{item.practice}</p>
      </div>

      {/* 依据摊在卡里，不藏在折叠层：这条方法凭什么成立，得能当场读完。 */}
      <div className="hero-evidence">
        <span className="evidence-label">
          <Icon name="flask" size={12} />
          研究依据
        </span>
        <p className="evidence-body">{item.evidence}</p>
        <p className="evidence-citation">
          {item.citation}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              {item.sourceLabel ?? '来源'}
              <Icon name="external" size={11} />
            </a>
          ) : null}
        </p>
      </div>

      <div className="deck-foot">{nav}</div>
    </article>
  )
}

function QuoteNote({ note }: { note: string }) {
  return (
    <p className="quote-note">
      <span className="quote-note-tag">白话</span>
      <span className="quote-note-text">{note}</span>
    </p>
  )
}

function QuoteHero({ item, nav }: { item: FireQuote; nav: ReactNode }) {
  return (
    <article className="hero-card quote-hero">
      <span className="quote-halo" aria-hidden="true" />
      <span className="quote-watermark" aria-hidden="true">
        燃
      </span>
      <div className="hero-meta">
        <TypeBadge kind="quote" />
        <span className="theme-tag">{item.theme}</span>
        <div className="hero-actions">
          <CopyButton key={item.id} text={emberText(item)} />
          <FavoriteButton itemId={item.id} label="收下这一焰" />
        </div>
      </div>

      <blockquote className="quote-body">{item.body}</blockquote>
      <div className="quote-byline">
        <span className="attribution-line" aria-hidden="true" />
        <span>{item.attribution}</span>
        <span className="attribution-work">{item.source}</span>
      </div>

      {item.note ? <QuoteNote note={item.note} /> : null}

      <div className="deck-foot">
        <span className="deck-note">
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              出处
              <Icon name="external" size={11} />
            </a>
          ) : item.translated ? (
            '中文译文'
          ) : (
            ''
          )}
        </span>
        {nav}
      </div>
    </article>
  )
}

const MethodCard = memo(function MethodCard({ item, index }: { item: FireMethod; index: number }) {
  return (
    <article className="fire-card method-card">
      <div className="fire-card-top">
        <span className="fire-card-index">M{String(index + 1).padStart(2, '0')}</span>
        <span className="theme-tag">{item.theme}</span>
        <FavoriteButton itemId={item.id} />
      </div>
      {/* 标题说做什么，下面一句只说为什么，合成一块读，不再各说一遍。 */}
      <div className="fire-card-lead">
        <h3 className="fire-card-title">{item.title}</h3>
        <p className="fire-card-summary">{item.summary}</p>
      </div>
      <div className="practice-box">
        <span className="practice-label">
          <Icon name="bulb" size={14} />
          现在就做
        </span>
        <p>{item.practice}</p>
      </div>
      <ScienceDetails item={item} />
    </article>
  )
})

const QuoteCard = memo(function QuoteCard({ item, index }: { item: FireQuote; index: number }) {
  return (
    <article className="fire-card quote-card">
      <div className="fire-card-top">
        <span className="fire-card-index">Q{String(index + 1).padStart(2, '0')}</span>
        <span className="theme-tag">{item.theme}</span>
        <FavoriteButton itemId={item.id} />
      </div>
      <Icon name="quote" size={22} className="quote-mark" />
      <blockquote className="fire-quote">{item.body}</blockquote>
      {item.note ? <QuoteNote note={item.note} /> : null}
      <footer className="fire-quote-footer">
        <span className="quote-attribution">{item.attribution}</span>
        <span className="quote-source">{item.source}</span>
        {item.sourceUrl ? (
          <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="查看出处">
            <Icon name="external" size={12} />
          </a>
        ) : null}
        {item.translated ? <span className="translation-mark">中文译文</span> : null}
      </footer>
    </article>
  )
})

export function FireView() {
  const { data } = useApp()
  const [filter, setFilter] = useState<FireFilter>('all')

  const methods = useMemo(() => FIRE_ITEMS.filter((item): item is FireMethod => item.kind === 'method'), [])
  const quotes = useMemo(() => FIRE_ITEMS.filter((item): item is FireQuote => item.kind === 'quote'), [])
  const methodIds = useMemo(() => methods.map((item) => item.id), [methods])
  const quoteIds = useMemo(() => quotes.map((item) => item.id), [quotes])
  const methodCursor = useDeckCursor('method', methodIds)
  const quoteCursor = useDeckCursor('quote', quoteIds)
  const method = methods[methodCursor.index]
  const quote = quotes[quoteCursor.index]

  const methodIndex = useMemo(
    () => new Map(methods.map((item, index) => [item.id, index])),
    [methods],
  )
  const quoteIndex = useMemo(
    () => new Map(quotes.map((item, index) => [item.id, index])),
    [quotes],
  )
  const favoriteIds = useMemo(() => new Set(data.favorites), [data.favorites])
  const savedMethods = useMemo(
    () => methods.filter((item) => favoriteIds.has(item.id)),
    [favoriteIds, methods],
  )
  const savedQuotes = useMemo(
    () => quotes.filter((item) => favoriteIds.has(item.id)),
    [favoriteIds, quotes],
  )
  const showMethods = filter === 'all' || filter === 'method' || (filter === 'saved' && savedMethods.length > 0)
  const showQuotes = filter === 'all' || filter === 'quote' || (filter === 'saved' && savedQuotes.length > 0)
  const savedTotal = savedMethods.length + savedQuotes.length
  const visibleMethodList = filter === 'saved' ? savedMethods : methods
  const visibleQuoteList = filter === 'saved' ? savedQuotes : quotes
  const nothingSaved = filter === 'saved' && savedTotal === 0

  return (
    <div className="fire-view">
      <h1 className="sr-only">火种</h1>

      {/* Both decks stay put whatever tab is picked: they are the page's
          anchor, and hiding them made the top unreachable once a filter
          was chosen. Each remembers where the reader stopped. */}
      {method ? (
        <FireDeck
          label="科学方法"
          tone="brass"
          items={methods}
          index={methodCursor.index}
          onStep={methodCursor.step}
          announce={(item, at) => `第 ${at + 1} 条，共 ${methods.length} 条：${item.title}`}
        >
          {(item, nav) => <MethodHero item={item} nav={nav} />}
        </FireDeck>
      ) : null}

      {quote ? (
        <FireDeck
          label="燃句"
          tone="ember"
          items={quotes}
          index={quoteCursor.index}
          onStep={quoteCursor.step}
          announce={(item, at) => `第 ${at + 1} 条，共 ${quotes.length} 条：${item.body}`}
        >
          {(item, nav) => <QuoteHero item={item} nav={nav} />}
        </FireDeck>
      ) : null}

      <div className="fire-tabs" role="group" aria-label="火种分类">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={filter === item.value}
            className={cx('fire-tab', filter === item.value && 'is-active')}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {nothingSaved ? (
        <EmptyState
          mark="留"
          title="还没有收下哪一簇"
          body="看到一句合用的话、一个想试的方法，就点一下『收下』。它们会在这里重逢。"
          compact
        >
          <Button variant="secondary" onClick={() => setFilter('all')}>
            去看看全部
          </Button>
        </EmptyState>
      ) : (
        <>
          {showMethods && visibleMethodList.length ? (
            <section className="fire-section" aria-labelledby="fire-methods-title">
              <div className="fire-section-head">
                <h2 id="fire-methods-title">方法与证据</h2>
                <p className="fire-section-note">能上手，也有出处。</p>
              </div>
              <div className="fire-grid">
                {visibleMethodList.map((item) => (
                  <MethodCard key={item.id} item={item} index={methodIndex.get(item.id) ?? 0} />
                ))}
              </div>
            </section>
          ) : null}

          {showQuotes && visibleQuoteList.length ? (
            <section className="fire-section" aria-labelledby="fire-quotes-title">
              <div className="fire-section-head">
                <h2 id="fire-quotes-title">留下的燃句</h2>
                <p className="fire-section-note">替说不出口的那部分，说一句。</p>
              </div>
              <div className="quote-grid">
                {visibleQuoteList.map((item) => (
                  <QuoteCard key={item.id} item={item} index={quoteIndex.get(item.id) ?? 0} />
                ))}
              </div>
            </section>
          ) : null}

          {filter === 'saved' && savedTotal > 0 ? (
            <button type="button" className="back-to-all" onClick={() => setFilter('all')}>
              <Icon name="arrowLeft" size={14} />
              回到全部火种
            </button>
          ) : null}
        </>
      )}

      <footer className="fire-colophon">
        <Icon name="shield" size={15} />
        <p>
          这里的方法来自公开发表的心理学与行为科学研究，但个体差异真实存在。把它当作可试验的线索，而不是保证。
          文献出处附在卡片内；外文引文为中文译文，已尽量贴近原意。
        </p>
      </footer>

      <BackToTop />
    </div>
  )
}
