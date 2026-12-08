/**
 * Every tag already in use, most used first. Suggestions in the tag editor
 * and the filter panel both read the same order.
 */
export function collectTags(ideas: ReadonlyArray<{ tags: string[] }>): string[] {
  const counts = new Map<string, number>()
  for (const idea of ideas) {
    for (const tag of idea.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([tag]) => tag)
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
