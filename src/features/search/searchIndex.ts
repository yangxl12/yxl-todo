import { DOMAIN_MAP, PRIORITY_LABEL } from '../../lib/domains'
import type { AppData, ComposerDraft } from '../../lib/types'
import { normalizeSearch as normalize, originalOffset, safeOffset } from './searchText'
import type { FireItem } from '../fire/fireContent'

export type SearchTarget =
  | { kind: 'idea'; id: string }
  | { kind: 'draft' }
  | { kind: 'goal'; id: string }
  | { kind: 'task'; id: string; goalId: string }
  | { kind: 'fire'; id: string }

export type SearchCategory = 'ideas' | 'goals' | 'fire'
export type SearchLimits = Record<SearchCategory, number>

export interface SearchSource extends Pick<AppData, 'ideas' | 'goals'> {
  fire: FireItem[]
  draft: ComposerDraft | null
}

interface Entry {
  target: SearchTarget
  category: SearchCategory
  title: string
  context?: string
  detail: string[]
}

interface IndexedEntry extends Entry {
  normalizedTitle: string
  normalizedDetail: string[]
  normalizedContext: string
}

export interface SearchResult {
  target: SearchTarget
  title: string
  context?: string
  excerpt?: string
}

export type SearchPage = Record<SearchCategory, { total: number; results: SearchResult[] }>
export type SearchRequest =
  | { source: SearchSource }
  | { id: number; query: string; limits: SearchLimits }

export interface SearchResponse {
  id: number
  page: SearchPage
}

function ideaTitle(text: string) {
  return /[^\s][^\n]*/.exec(text)?.[0].trimEnd() ?? '无标题念头'
}

function buildSearchIndex({ ideas, draft, goals, fire }: SearchSource): IndexedEntry[] {
  const entries: Entry[] = []
  for (const idea of ideas) {
    entries.push({
      target: { kind: 'idea', id: idea.id }, category: 'ideas', title: ideaTitle(idea.text),
      detail: [idea.text, ...idea.tags],
    })
  }
  if (draft) {
    entries.push({
      target: { kind: 'draft' }, category: 'ideas', title: ideaTitle(draft.text),
      context: '草稿', detail: [draft.text, ...draft.tags],
    })
  }
  for (const goal of goals) {
    const domain = DOMAIN_MAP[goal.domain].label
    entries.push({
      target: { kind: 'goal', id: goal.id }, category: 'goals', title: goal.title,
      context: domain, detail: [goal.why, goal.dueDate ?? ''],
    })
    for (const task of goal.tasks) {
      entries.push({
        target: { kind: 'task', id: task.id, goalId: goal.id }, category: 'goals', title: task.title,
        context: goal.title, detail: [domain, task.dueDate ?? '', PRIORITY_LABEL[task.priority]],
      })
    }
  }
  for (const item of fire) {
    entries.push({
      target: { kind: 'fire', id: item.id }, category: 'fire',
      title: item.kind === 'method' ? item.title : item.body,
      context: item.kind === 'method' ? item.theme : item.attribution,
      detail: item.kind === 'method'
        ? [item.summary, ...(item.steps ?? []), item.practice, item.evidence, item.citation, item.sourceLabel ?? '', item.sourceUrl ?? '']
        : [item.theme, item.title, item.excerpt ?? '', item.note ?? '', item.practice ?? '', item.source, item.sourceUrl ?? ''],
    })
  }
  return entries.map((entry) => {
    const normalizedDetail = entry.detail.map(normalize)
    return {
      ...entry,
      normalizedDetail,
      normalizedTitle: entry.title === entry.detail[0] ? normalizedDetail[0] : normalize(entry.title),
      normalizedContext: normalize(entry.context ?? ''),
    }
  })
}

function crop(text: string, offset: number, length: number) {
  const start = safeOffset(text, offset)
  const end = safeOffset(text, start + length)
  return `${start ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

function excerptFor(entry: IndexedEntry, terms: string[]) {
  const matchingField = entry.normalizedDetail.findIndex((field) =>
    terms.some((term) => !entry.normalizedTitle.includes(term) && field.includes(term)),
  )
  if (matchingField === -1) return undefined

  const value = entry.detail[matchingField].replace(/\s+/g, ' ').trim()
  const normalized = normalize(value)
  const firstMatch = terms
    .filter((term) => !entry.normalizedTitle.includes(term) && normalized.includes(term))
    .reduce((first, term) => Math.min(first, normalized.indexOf(term)), normalized.length)
  const start = firstMatch === normalized.length ? 0 : Math.max(0, originalOffset(value, normalized, firstMatch) - 18)
  return crop(value, start, 90)
}

// Limit even a single-line, unbroken note to a snippet around its first match.
function snippet(text: string, normalized: string, terms: string[]) {
  if (text.length <= 120) return text
  let first = normalized.length
  for (const word of terms) {
    const at = normalized.indexOf(word)
    if (at >= 0 && at < first) first = at
  }
  const start = first === normalized.length ? 0 : Math.max(0, originalOffset(text, normalized, first) - 14)
  return crop(text, start, 120)
}

export function createSearchIndex(source: SearchSource) {
  const index = buildSearchIndex(source)
  let previousQuery: string | undefined
  let terms: string[] = []
  let matches: { entry: IndexedEntry; score: number }[] = []
  return (query: string, limits: SearchLimits): SearchPage => {
    if (query !== previousQuery) {
      previousQuery = query
      const phrase = normalize(query).trim()
      terms = phrase.split(/\s+/)
      matches = index.flatMap((entry) => {
        const titleMatches = terms.filter((term) => entry.normalizedTitle.includes(term)).length
        const matchesAll = titleMatches === terms.length || terms.every((term) =>
          entry.normalizedTitle.includes(term) || entry.normalizedContext.includes(term)
          || entry.normalizedDetail.some((field) => field.includes(term)),
        )
        if (!matchesAll) return []
        return [{ entry, score: entry.normalizedTitle.startsWith(phrase) ? terms.length + 1 : titleMatches }]
      }).sort((a, b) => b.score - a.score)
    }
    const page: SearchPage = {
      ideas: { total: 0, results: [] },
      goals: { total: 0, results: [] },
      fire: { total: 0, results: [] },
    }
    for (const { entry } of matches) {
      const group = page[entry.category]
      group.total += 1
      if (group.results.length >= limits[entry.category]) continue
      group.results.push({
        target: entry.target,
        title: snippet(entry.title, entry.normalizedTitle, terms),
        context: entry.context && snippet(entry.context, entry.normalizedContext, terms),
        excerpt: excerptFor(entry, terms),
      })
    }
    return page
  }
}
