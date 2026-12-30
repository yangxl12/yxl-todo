import { PRIORITY_LABEL } from '../../lib/domains'
import type { ComposerDraft, Goal, Idea, Task } from '../../lib/types'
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

export interface SearchSource {
  ideas: Pick<Idea, 'id' | 'text' | 'tags'>[]
  goals: (Pick<Goal, 'id' | 'title' | 'why'> & { tasks: Pick<Task, 'id' | 'title' | 'priority'>[] })[]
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
  const entries: IndexedEntry[] = []
  function add(entry: Entry) {
    const normalizedDetail = entry.detail.map(normalize)
    entries.push({
      ...entry, normalizedDetail,
      normalizedTitle: entry.title === entry.detail[0] ? normalizedDetail[0] : normalize(entry.title),
      normalizedContext: entry.context ? normalize(entry.context) : '',
    })
  }
  for (const idea of ideas) {
    add({
      target: { kind: 'idea', id: idea.id }, category: 'ideas', title: ideaTitle(idea.text),
      detail: [idea.text, ...idea.tags],
    })
  }
  if (draft) {
    add({
      target: { kind: 'draft' }, category: 'ideas', title: ideaTitle(draft.text),
      context: '草稿', detail: [draft.text, ...draft.tags],
    })
  }
  for (const goal of goals) {
    add({
      target: { kind: 'goal', id: goal.id }, category: 'goals', title: goal.title,
      detail: [goal.why],
    })
    for (const task of goal.tasks) {
      add({
        target: { kind: 'task', id: task.id, goalId: goal.id }, category: 'goals', title: task.title,
        context: goal.title, detail: [PRIORITY_LABEL[task.priority]],
      })
    }
  }
  for (const item of fire) {
    add({
      target: { kind: 'fire', id: item.id }, category: 'fire',
      title: item.kind === 'method' ? item.title : item.body,
      context: item.kind === 'method' ? item.theme : item.attribution,
      detail: item.kind === 'method'
        ? [item.summary, ...(item.steps ?? []), item.practice, item.evidence, item.citation, item.sourceLabel ?? '', item.sourceUrl ?? '']
        : [item.theme, item.title, item.excerpt ?? '', item.note ?? '', item.practice ?? '', item.source, item.sourceUrl ?? ''],
    })
  }
  return entries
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

// A title prefix ranks highest, followed by the number of title hits.
// Buckets preserve the original order for tied entries without a full sort.
function rank(index: IndexedEntry[], phrase: string, terms: string[]) {
  const scores: IndexedEntry[][] = []
  entries: for (const entry of index) {
    let score = 0
    for (const term of terms) {
      if (entry.normalizedTitle.includes(term)) score++
      else if (!entry.normalizedContext.includes(term) &&
        !entry.normalizedDetail.some(field => field.includes(term))) continue entries
    }
    if (entry.normalizedTitle.startsWith(phrase)) score = terms.length + 1
    const bucket = scores[score] ??= []
    bucket.push(entry)
  }
  const matches: Record<SearchCategory, IndexedEntry[]> = { ideas: [], goals: [], fire: [] }
  for (const bucket of scores.reverse()) {
    if (bucket) for (const entry of bucket) matches[entry.category].push(entry)
  }
  return matches
}

export function createSearchIndex(source: SearchSource) {
  const index = buildSearchIndex(source)
  let previousQuery: string | undefined
  let terms: string[] = []
  let matches: ReturnType<typeof rank>
  return (query: string, limits: SearchLimits): SearchPage => {
    if (query !== previousQuery) {
      previousQuery = query
      const phrase = normalize(query).trim()
      terms = phrase.split(/\s+/)
      matches = rank(index, phrase, terms)
    }
    function group(category: SearchCategory) {
      const items = matches[category]
      const results = items.slice(0, limits[category]).map(entry => ({
        target: entry.target,
        title: snippet(entry.title, entry.normalizedTitle, terms),
        context: entry.context && snippet(entry.context, entry.normalizedContext, terms),
        excerpt: excerptFor(entry, terms),
      }))
      return { total: items.length, results }
    }
    return { ideas: group('ideas'), goals: group('goals'), fire: group('fire') }
  }
}
