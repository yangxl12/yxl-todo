import { DOMAIN_MAP, PRIORITY_LABEL } from '../../lib/domains'
import type { AppData, ComposerDraft } from '../../lib/types'
import { getFireLibrary } from '../fire/fireLibrary'

export type SearchTarget =
  | { kind: 'idea'; id: string }
  | { kind: 'draft' }
  | { kind: 'goal'; id: string }
  | { kind: 'task'; id: string; goalId: string }
  | { kind: 'fire'; id: string }

type SearchCategory = 'ideas' | 'goals' | 'fire'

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
  searchableText: string
}

export interface SearchResult {
  target: SearchTarget
  title: string
  context?: string
  excerpt?: string
}

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('zh-CN')

function ideaTitle(text: string) {
  return text.split('\n').find((line) => line.trim())?.trim() ?? '无标题念头'
}

export function buildSearchIndex(data: AppData, draft: ComposerDraft | null): IndexedEntry[] {
  const entries: Entry[] = []
  for (const idea of data.ideas) {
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
  for (const goal of data.goals) {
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
  for (const item of getFireLibrary(data.fireCards, data.fireHidden)) {
    entries.push({
      target: { kind: 'fire', id: item.id }, category: 'fire',
      title: item.kind === 'method' ? item.title : item.body,
      context: item.kind === 'method' ? item.theme : item.attribution,
      detail: item.kind === 'method'
        ? [item.summary, ...(item.steps ?? []), item.practice, item.evidence, item.citation, item.sourceLabel ?? '', item.sourceUrl ?? '']
        : [item.theme, item.title, item.excerpt ?? '', item.note ?? '', item.practice ?? '', item.source, item.sourceUrl ?? ''],
    })
  }
  return entries.map((entry) => ({
    ...entry,
    normalizedTitle: normalize(entry.title),
    normalizedDetail: entry.detail.map(normalize),
    searchableText: normalize([entry.title, entry.context, ...entry.detail].join('\n')),
  }))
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
    .reduce((first, term) => Math.min(first, normalized.indexOf(term)), value.length)
  const start = firstMatch === value.length ? 0 : Math.max(0, firstMatch - 18)
  const end = start + 90
  return `${start ? '…' : ''}${value.slice(start, end)}${value.length > end ? '…' : ''}`
}

export function searchLibrary(index: IndexedEntry[], query: string) {
  const groups: Record<SearchCategory, SearchResult[]> = { ideas: [], goals: [], fire: [] }
  const phrase = normalize(query).trim()
  if (!phrase) return groups

  const terms = phrase.split(/\s+/)
  const matches = index
    .filter((entry) => terms.every((term) => entry.searchableText.includes(term)))
    .map((entry) => ({
      entry,
      score: entry.normalizedTitle.startsWith(phrase)
        ? terms.length + 1
        : terms.filter((term) => entry.normalizedTitle.includes(term)).length,
    }))
    .sort((a, b) => b.score - a.score)

  for (const { entry } of matches) {
    groups[entry.category].push({
      target: entry.target, title: entry.title, context: entry.context, excerpt: excerptFor(entry, terms),
    })
  }
  return groups
}
