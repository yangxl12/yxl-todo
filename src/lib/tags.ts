const compareTags = new Intl.Collator('zh-CN').compare

/**
 * Every tag already in use, most used first. Suggestions in the tag editor
 * and the filter panel both read the same order.
 */
export function tagCounts(ideas: ReadonlyArray<{ tags: string[] }>): [string, number][] {
  const counts = new Map<string, number>()
  for (const idea of ideas) {
    const tags = idea.tags.length > 1 ? new Set(idea.tags) : idea.tags
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || compareTags(a[0], b[0]))
}

export function collectTags(ideas: ReadonlyArray<{ tags: string[] }>): string[] {
  return tagCounts(ideas).map(([tag]) => tag)
}

export function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const tag of value) {
    if (typeof tag !== 'string') continue
    const cleaned = tag.replace(/\s+/g, ' ').trim().slice(0, 24)
    const lower = cleaned.toLocaleLowerCase('zh-CN')
    if (!cleaned || seen.has(lower)) continue
    seen.add(lower)
    result.push(cleaned)
    if (result.length >= 12) break
  }
  return result
}
