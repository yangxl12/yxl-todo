import { addDays, toDateKey } from '../../lib/date'
import type { Idea } from '../../lib/types'

export function ideaDate(idea: Idea) {
  return toDateKey(new Date(idea.createdAt))
}

export function archiveMonths(ideas: readonly Idea[]) {
  const groups = new Map<string, Idea[]>()
  for (const idea of [...ideas].sort((a, b) => b.createdAt - a.createdAt)) {
    const key = ideaDate(idea).slice(0, 7)
    const group = groups.get(key)
    if (group) group.push(idea)
    else groups.set(key, [idea])
  }
  return [...groups]
}

export function monthLabel(key: string) {
  return `${key.slice(0, 4)}年${Number(key.slice(5, 7))}月`
}

export function archiveSummary(text: string) {
  const line = text.trimStart().split(/\r?\n/, 1)[0]
  const title = line.replace(/^(?:\\?#){1,6}\s+/, '').trim()
  return title || '无标题念头'
}

export function shiftMonth(date: Date, offset: number) {
  const first = new Date(date)
  first.setMonth(date.getMonth() + offset, 1)
  return first
}

export function calendarDays(month: Date) {
  const first = shiftMonth(month, 0)
  const leading = (first.getDay() + 6) % 7
  const last = addDays(shiftMonth(first, 1), -1)
  const cells = Math.ceil((leading + last.getDate()) / 7) * 7
  return Array.from({ length: cells }, (_, index) => addDays(first, index - leading))
}
