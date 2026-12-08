import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Modal } from '../../components/Modal'
import type { SearchLimits, SearchPage, SearchTarget } from './searchIndex'
import { useLibrarySearch } from './useLibrarySearch'

const GROUPS = [
  { key: 'ideas', label: '念头' },
  { key: 'goals', label: '目标与任务' },
  { key: 'fire', label: '火种' },
] as const
const PAGE_SIZE = 8
const INITIAL_LIMITS: SearchLimits = { ideas: PAGE_SIZE, goals: PAGE_SIZE, fire: PAGE_SIZE }

function SearchGroup({ label, group: { results, total }, onMore, onSelect }: {
  label: string
  group: SearchPage[keyof SearchPage]
  onMore: () => void
  onSelect: (target: SearchTarget) => void
}) {
  if (!results.length) return null

  return (
    <section className="search-group" aria-label={label}>
      <h3>{label}</h3>
      <ul>
        {results.map(({ target, title, context, excerpt }) => (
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
      {results.length < total ? (
        <Button variant="ghost" iconAfter="chevronDown" onClick={onMore}>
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
  const [query, setQuery] = useState('')
  const [pagination, setPagination] = useState<{ term: string; limits: SearchLimits }>()
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const pending = useRef<SearchTarget | null>(null)
  const pendingKey = useRef<{ term: string; key: string } | null>(null)
  const term = query.trim()
  const limits = pagination?.term === term ? pagination.limits : INITIAL_LIMITS
  const groups = useLibrarySearch(open, term, limits)
  const total = groups ? GROUPS.reduce((count, { key }) => count + groups[key].total, 0) : 0

  // Enter and the arrow keys still work when typed before the worker replies.
  useLayoutEffect(() => {
    const action = pendingKey.current
    if (!open || !groups || !action) return
    pendingKey.current = null
    if (action.term !== term || document.activeElement !== input.current) return
    const buttons = results.current?.querySelectorAll<HTMLButtonElement>('.search-result')
    if (!buttons?.length) return
    if (action.key === 'Enter') buttons[0].click()
    else buttons[action.key === 'ArrowDown' ? 0 : buttons.length - 1].focus()
  }, [groups, open, term])

  const select = (target: SearchTarget) => {
    if (!open || pending.current) return
    pending.current = target
    onClose()
  }

  const afterClose = () => {
    const target = pending.current
    pending.current = null
    setQuery('')
    setPagination(undefined)
    pendingKey.current = null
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
    const inInput = event.target === input.current
    if (term && groups === undefined && inInput) {
      event.preventDefault()
      pendingKey.current = { term, key: event.key }
      return
    }
    const buttons = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('.search-result') ?? [])
    const current = buttons.findIndex((button) => button === event.target)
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
              value={query} onChange={(event) => {
                pendingKey.current = null
                setPagination(undefined)
                setQuery(event.target.value)
              }} />
            {query ? (
              <IconButton label="清空搜索" icon="close" size={15}
                onPointerDown={(event) => event.preventDefault()} onClick={() => {
                pendingKey.current = null
                setPagination(undefined)
                setQuery('')
                input.current?.focus()
              }} />
            ) : null}
          </div>
          <button type="button" className="search-close" onClick={onClose}>关闭</button>
        </div>
        <p className="sr-only" role="status">
          {groups ? (total ? `找到 ${total} 条结果` : '没有匹配的内容') : ''}
        </p>
        {term ? (
          <div className="search-results" ref={results} aria-busy={groups === undefined}>
            {groups === undefined ? <p className="search-empty">正在搜索…</p> : null}
            {groups === null ? <p className="search-empty" role="status">搜索未能加载，请刷新后重试。</p> : null}
            {groups && total === 0 ? <p className="search-empty" aria-hidden="true">没有匹配的内容</p> : null}
            {groups && GROUPS.map(({ key, label }) => (
              <SearchGroup key={key} label={label} group={groups[key]} onSelect={select}
                onMore={() => setPagination({ term, limits: { ...limits, [key]: limits[key] + PAGE_SIZE } })} />
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
