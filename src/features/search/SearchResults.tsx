import { useMemo, type ReactNode } from 'react'
import { Button } from '../../components/Button'
import { Icon, type IconName } from '../../components/Icon'
import { formatNoteTime } from '../../lib/date'
import { ideaLabel } from '../../lib/ideaImages'
import { useApp } from '../../lib/store'
import { matchMarks, normalizeSearch, safeOffset } from './searchText'
import type { SearchPage, SearchResult, SearchTarget } from './searchIndex'

const ICONS: Record<SearchTarget['kind'], IconName> = {
  idea: 'notes', draft: 'edit', goal: 'target', task: 'checkCircle', fire: 'flame',
}

type OnSelect = (target: SearchTarget) => void

/** Use literal text offsets. Preserve punctuation and the original accessible name. */
function highlight(text: string, terms: string[]): ReactNode {
  if (!terms.length) return text
  const marks = matchMarks(text, terms)
  const first = marks.indexOf(1)
  if (first < 0) return text
  const parts: ReactNode[] = []
  let start = 0
  // The match may be beyond the first two lines of a long title.
  if (first > 24) {
    start = safeOffset(text, first - 14)
    parts.push('…')
  }
  for (let i = start; i < text.length; i++) {
    if (!marks[i]) continue
    if (i > start) parts.push(text.slice(start, i))
    const from = i
    while (marks[i + 1]) i++
    parts.push(<mark key={from}>{text.slice(from, i + 1)}</mark>)
    start = i + 1
  }
  parts.push(text.slice(start))
  return parts
}

function ResultRow({ result, terms, onSelect }: { result: SearchResult; terms: string[]; onSelect: OnSelect }) {
  const { target, context, excerpt } = result
  const title = result.title.replace(/^#{1,6}\s+/, '') || result.title
  const subtitle = [target.kind === 'task' && '任务', context, excerpt].filter(Boolean).join(' · ')
  return (
    <li>
      <button type="button" className="search-result" onClick={() => onSelect(target)}
        aria-label={[title, subtitle].filter(Boolean).join(' ')}>
        <Icon name={ICONS[target.kind]} className={`search-icon search-icon-${target.kind}`} size={19} />
        <span className="search-result-copy">
          <span className="search-result-title">{highlight(title, terms)}</span>
          {subtitle && <span className="search-result-context">{highlight(subtitle, terms)}</span>}
        </span>
        <Icon name="arrowUpRight" size={16} />
      </button>
    </li>
  )
}

export function SearchGroup({ label, group: { results, total }, term, onMore, onSelect }: {
  label: string
  group: SearchPage[keyof SearchPage]
  term: string
  onMore: () => void
  onSelect: OnSelect
}) {
  if (!results.length) return null
  const words = normalizeSearch(term).split(/\s+/)
  return (
    <section className="search-group" aria-label={label}>
      <h3>{label}<span className="tabular">{total}</span></h3>
      <ul>
        {results.map(result => (
          <ResultRow key={JSON.stringify(result.target)} result={result} terms={words} onSelect={onSelect} />
        ))}
      </ul>
      {results.length < total && (
        <Button variant="ghost" size="small" iconAfter="chevronDown" onClick={onMore}>显示更多{label}</Button>
      )}
    </section>
  )
}

export function RecentEdits({ onSelect }: { onSelect: OnSelect }) {
  const { data: { ideas, goals, fireCards } } = useApp()
  const recent = useMemo(() => {
    const items: (SearchResult & { updatedAt: number })[] = []
    // Only format candidates for the three slots. Equal timestamps keep
    // their library order, as in a stable descending sort.
    const qualifies = (time: number) => items.length < 3 || time > items[2].updatedAt
    const add = (item: typeof items[number]) => {
      const before = items.findIndex(other => other.updatedAt < item.updatedAt)
      items.splice(before < 0 ? items.length : before, 0, item)
      if (items.length > 3) items.pop()
    }
    for (const idea of ideas) {
      if (!qualifies(idea.updatedAt)) continue
      add({
        updatedAt: idea.updatedAt, target: { kind: 'idea', id: idea.id },
        title: ideaLabel(idea).trim().slice(0, 80).split('\n')[0], context: '念头',
      })
    }
    for (const { id, title, updatedAt } of goals) {
      if (qualifies(updatedAt)) add({ updatedAt, target: { kind: 'goal', id }, title: title.slice(0, 80), context: '目标' })
    }
    for (const card of fireCards) if (qualifies(card.updatedAt)) add({
      updatedAt: card.updatedAt, target: { kind: 'fire', id: card.id }, context: '火种',
      title: (card.kind === 'method' ? card.title : card.body).slice(0, 80),
    })
    return items
  }, [ideas, goals, fireCards])
  if (!recent.length) return <p className="search-empty">可以搜索念头、标签、目标、任务和火种。多个关键词用空格隔开。</p>
  return (
    <section className="search-group search-recent" aria-label="最近编辑">
      <h3>最近编辑</h3>
      <ul>
        {recent.map(item => (
          <ResultRow key={JSON.stringify(item.target)} result={{ ...item, excerpt: formatNoteTime(item.updatedAt) }}
            terms={[]} onSelect={onSelect} />
        ))}
      </ul>
    </section>
  )
}
