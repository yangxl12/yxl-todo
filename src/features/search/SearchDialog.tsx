import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import { loadDraft } from '../../lib/draft'
import { useApp } from '../../lib/store'
import { buildSearchIndex, searchLibrary, type SearchResult, type SearchTarget } from './searchIndex'

const GROUPS = [
  { key: 'ideas', label: '念头' },
  { key: 'goals', label: '目标与任务' },
  { key: 'fire', label: '火种' },
] as const
const PAGE_SIZE = 8

function SearchGroup({ label, results, onSelect }: {
  label: string
  results: SearchResult[]
  onSelect: (target: SearchTarget) => void
}) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  if (!results.length) return null

  return (
    <section className="search-group" aria-label={label}>
      <h3>{label}</h3>
      <ul>
        {results.slice(0, limit).map(({ target, title, context, excerpt }) => (
          <li key={JSON.stringify(target)}>
            <button type="button" className="search-result" onClick={() => onSelect(target)}>
              <span className="search-result-copy">
                <span className="search-result-title">{title}</span>
                {context || excerpt ? (
                  <span className="search-result-context">
                    {target.kind === 'task' ? '任务 · ' : ''}{[context, excerpt].filter(Boolean).join(' · ')}
                  </span>
                ) : null}
              </span>
              <Icon name="arrowRight" size={15} />
            </button>
          </li>
        ))}
      </ul>
      {results.length > limit ? (
        <Button variant="ghost" iconAfter="chevronDown" onClick={() => setLimit(limit + PAGE_SIZE)}>
          显示更多{label}
        </Button>
      ) : null}
    </section>
  )
}

interface SearchDialogProps {
  open: boolean
  onClose: () => void
  onFinish: (target: SearchTarget | null) => void
}

export function SearchDialog({ open, onClose, onFinish }: SearchDialogProps) {
  const { data } = useApp()
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const pending = useRef<SearchTarget | null>(null)
  const term = query.trim()
  const hasQuery = Boolean(term)
  const index = useMemo(() => hasQuery ? buildSearchIndex(data, loadDraft()) : [], [data, hasQuery])
  const groups = useMemo(() => searchLibrary(index, term), [index, term])
  const total = GROUPS.reduce((count, { key }) => count + groups[key].length, 0)

  const select = (target: SearchTarget) => {
    if (!open || pending.current) return
    pending.current = target
    onClose()
  }

  const afterClose = () => {
    const target = pending.current
    pending.current = null
    setQuery('')
    onFinish(target)
  }

  const handleKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('.search-result') ?? [])
    const current = buttons.findIndex((button) => button === event.target)
    const inInput = event.target === input.current
    if (!buttons.length || (!inInput && current === -1)) return

    if (event.key === 'Enter' && inInput) {
      event.preventDefault()
      buttons[0].click()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = event.key === 'ArrowDown' ? current + 1 : current - 1
      if (inInput) buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1].focus()
      else if (buttons[next]) buttons[next].focus()
      else input.current?.focus()
    }
  }

  return (
    <Modal open={open} onClose={onClose} onAfterClose={afterClose} initialFocusRef={input}
      labelledBy="search-title" panelClassName="search-dialog">
      <div onKeyDown={handleKeys} className="search-content">
        <h2 id="search-title" className="sr-only">全局搜索</h2>
        <div className="search-header">
          <div className="search-field">
            <Icon name="search" size={20} />
            <input ref={input} type="search" autoComplete="off" enterKeyHint="search"
              aria-label="搜索全部内容" placeholder="搜索全部内容"
              value={query} onChange={(event) => setQuery(event.target.value)} />
            {query ? (
              <IconButton label="清空搜索" icon="close" size={15}
                onPointerDown={(event) => event.preventDefault()} onClick={() => {
                setQuery('')
                input.current?.focus()
              }} />
            ) : null}
          </div>
          <button type="button" className="search-close" onClick={onClose}>关闭</button>
        </div>
        <p className="sr-only" role="status">
          {hasQuery ? (total ? `找到 ${total} 条结果` : '没有匹配的内容') : ''}
        </p>
        {hasQuery ? (
          <div className="search-results" ref={results}>
            {total === 0 ? <p className="search-empty" aria-hidden="true">没有匹配的内容</p> : null}
            {GROUPS.map(({ key, label }) => (
              <SearchGroup key={`${key}-${term}`} label={label} results={groups[key]} onSelect={select} />
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
