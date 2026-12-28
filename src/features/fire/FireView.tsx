import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { Button } from '../../components/Button'
import { CollectionActions } from '../../components/CollectionActions'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { PageFilter } from '../../components/PageFilter'
import { useToast } from '../../components/Toast'
import { focusItem } from '../../lib/itemFocus'
import type { FireCard } from '../../lib/types'
import type { ItemLocation } from '../../lib/useHashRoute'
import { jumpTo } from '../../lib/utils'
import {
  FIRE_ITEMS,
  FIRE_THEMES,
  type FireItem,
  type FireMethod,
  type FireQuote,
} from './fireContent'
import { FireDeck, useDeckCursor } from './FireDeck'
import { FireEditorSheet } from './FireEditorSheet'
import { MethodHero, QuoteHero, MethodCard, QuoteCard } from './FireCards'
import type { FireActions } from './FireActions'
import { getFireLibrary } from './fireLibrary'
import { REFERENCE_THEMES } from './fireReferences'
import { useApp } from '../../lib/store'

type FireFilter = 'all' | 'method' | 'quote' | 'saved' | 'custom' | FireItem['theme']

const FILTERS: Array<{ value: FireFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'method', label: '科学方法' },
  { value: 'quote', label: '燃句' },
  { value: 'saved', label: '收藏' },
  { value: 'custom', label: '我写的' },
]
const THEMES = [...FIRE_THEMES, ...REFERENCE_THEMES].map(theme => ({ value: theme, label: theme }))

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

const BUILTIN_IDS = new Set(FIRE_ITEMS.map((item) => item.id))

export default function FireView({ item, onChat, addRef }: {
  addRef: Ref<() => void>
  item?: ItemLocation
  onChat: FireActions['onChat']
}) {
  const { data, dispatch } = useApp()
  const { showToast } = useToast()
  const [filter, setFilter] = useState<FireFilter>('all')
  const showingSaved = filter === 'saved'
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorSession, setEditorSession] = useState(0)
  const newCardId = useRef<string | null>(null)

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
  const savedTotal = [...methods, ...quotes].filter(card => favoriteIds.has(card.id)).length
  const matches = (card: FireItem) => {
    if (filter === 'all' || filter === card.kind) return true
    if (filter === 'saved') return favoriteIds.has(card.id)
    if (filter === 'custom') return !BUILTIN_IDS.has(card.id)
    return card.theme === filter
  }
  const visibleMethodList = methods.filter(matches)
  const visibleQuoteList = quotes.filter(matches)
  const total = visibleMethodList.length + visibleQuoteList.length
  const nothingLeft = methods.length === 0 && quotes.length === 0
  const selected = [...FILTERS, ...THEMES].find(option => option.value === filter)?.label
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

  useImperativeHandle(addRef, () => () => {
    setEditorSession((session) => session + 1)
    setEditorOpen(true)
  }, [])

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
    newCardId.current = card.id
    showToast(card.kind === 'method' ? '方法卡已收进火种' : '燃句已收进火种')
  }

  return (
    <div className="fire-view">
      <CollectionActions>
        <button className="saved-filter" type="button" aria-label="我的收藏"
          aria-pressed={showingSaved} title={showingSaved ? '查看全部火种' : '我的收藏'}
          onClick={() => {
            setFilter(showingSaved ? 'all' : 'saved')
            jumpTo(0)
          }}>
          <Icon name="bookmark" size={20} filled={showingSaved} />
          <span className="tabular">收藏{savedTotal > 0 ? ` ${savedTotal}` : ''}</span>
        </button>
        <PageFilter
          title="火种筛选"
          showSelection={!showingSaved}
          filter={{
            label: '按类型或来源', options: FILTERS, value: filter, onChange: setFilter,
            extraGroup: { label: '按主题', options: THEMES },
          }}
        />
      </CollectionActions>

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
      ) : filter === 'saved' && total === 0 ? (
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
      ) : total === 0 ? (
        <EmptyState
          icon="spark"
          title={filter === 'custom' ? '还没有自己写的卡片' : `「${selected}」暂无火种`}
          body={filter === 'custom' ? '用加号记下一个方法或一句话。' : '试试其他筛选条件，或放回移走的内置卡。'}
          compact
        >
          <Button variant="secondary" onClick={() => setFilter('all')}>
            查看全部火种
          </Button>
        </EmptyState>
      ) : (
        <>
          {visibleMethodList.length ? (
            <section className="fire-section" aria-labelledby="fire-methods-title">
              <div className="fire-section-head">
                <Icon name="flask" size={20} />
                <h2 id="fire-methods-title">科学方法</h2><span className="tabular">{visibleMethodList.length}</span>
              </div>
              <FireList key={filter} className="fire-grid" items={visibleMethodList} revealId={revealId}
                render={(item) => <MethodCard key={item.id} item={item} onDelete={deleteItem} onChat={onChat} />}
              />
            </section>
          ) : null}

          {visibleQuoteList.length ? (
            <section className="fire-section" aria-labelledby="fire-quotes-title">
              <div className="fire-section-head">
                <Icon name="quote" size={21} />
                <h2 id="fire-quotes-title">燃句</h2><span className="tabular">{visibleQuoteList.length}</span>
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
        onAfterClose={() => {
          if (newCardId.current) focusItem(`fire-${newCardId.current}`)
          newCardId.current = null
        }}
      />

    </div>
  )
}
