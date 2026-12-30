import { parseDateKey } from './date'
import { isIdeaImage, MAX_IDEA_IMAGES } from './ideaImages'
import { POLISH_MODEL } from './models'
import type { AppData, ChatConversation, ChatMessage, FireCard, FireMethodCard, FireQuoteCard, Goal, Idea, Preferences, Task, TrashEntry } from './types'
import { newId } from './utils'
import { measureTrashEntry } from './trash'

export function defaultPreferences(): Preferences {
  return {
    apiKey: '', model: POLISH_MODEL.id, theme: 'system', ideaSort: 'recent',
    goalSort: 'newest', showGoalProgress: false,
  }
}

export function createEmptyData(): AppData {
  return {
    version: 1, ideas: [], goals: [], favorites: [], trash: [], fireCards: [], fireHidden: [], chats: [],
    prefs: defaultPreferences(),
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

type Raw = Record<string, unknown>
type Collection = 'ideas' | 'goals' | 'tasks' | 'favorites' | 'trash' | 'fireCards' | 'fireHidden' | 'chats' | 'preferences'
type Repair = 'dropped' | 'repaired'
export type BackupChanges = Partial<Record<Collection, Partial<Record<Repair, number>>>>
const isText = (value: unknown): value is string => typeof value === 'string'
const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15
const isDomain = (value: unknown) => ['work', 'study', 'health', 'life', 'create'].includes(String(value))
const isPriority = (value: unknown) => ['high', 'normal', 'low'].includes(String(value))
function validArray(value: unknown, check: (item: unknown) => boolean, limit = Infinity) {
  if (!Array.isArray(value) || value.length > limit) return false
  for (const item of value) if (!check(item)) return false
  return true
}
const isStroke = (value: unknown) => isRecord(value) &&
  (value.tool === 'pen' || value.tool === 'marker' || value.tool === 'highlighter') &&
  isText(value.color) && /^#[0-9a-f]{6}$/i.test(value.color) &&
  typeof value.width === 'number' && value.width > 0 && value.width <= 1000 &&
  Array.isArray(value.points) && value.points.length >= 3 && value.points.length % 3 === 0 &&
  value.points.every((n, i) => Number.isFinite(n) && (i % 3 === 2 ? n >= 0 && n <= 1 : Math.abs(n) <= 1e7))

// Stored snapshots must decode without destructive repair. A backup preview may
// report repairs, and the user can confirm them before replacing any data.
function decode(value: unknown, changes?: BackupChanges): AppData {
  if (!isRecord(value) || !Array.isArray(value.ideas) || !Array.isArray(value.goals)) {
    throw new Error('这份数据缺少念头或目标列表。')
  }
  if (value.version !== undefined && value.version !== 1) {
    throw new Error('不支持这个数据版本。')
  }
  const legacy = value.version === undefined
  const isDueDate = (value: unknown) => value === null || (isText(value) &&
    (changes ? parseDateKey(value) !== null : /^\d{4}-\d{2}-\d{2}$/.test(value)))
  // Absent is legal here — snapshots written before hand-ordering simply carry
  // no weight and fall back to when the goal was created.
  const isOptionalTime = (value: unknown) => value === undefined || isTime(value)

  const report = (group: Collection, change: Repair) => {
    if (!changes) throw new Error('本地数据有无法读取的记录。')
    const counts = (changes[group] ??= {})
    counts[change] = (counts[change] ?? 0) + 1
  }

  function fields<T>(raw: Raw, group: Collection, defaults: Raw, valid: Record<string, (v: unknown) => boolean>): T {
    let repaired = false
    const result = { ...raw }
    for (const field of Object.keys(valid)) {
      if (valid[field](raw[field])) continue
      if (!legacy || raw[field] !== undefined) repaired = true
      result[field] = defaults[field]
    }
    if (repaired) report(group, 'repaired')
    return result as T
  }

  function records<T extends { id: string }>(
    raw: unknown,
    group: Collection,
    read: (record: Raw) => T | null,
  ): T[] {
    if (!Array.isArray(raw)) {
      // The first v1 release did not persist a trash collection, and fire cards
      // only exist since the fire page learned to take them.
      if (raw !== undefined || (!legacy && group !== 'trash' && group !== 'fireCards')) report(group, 'repaired')
      return []
    }
    const result: T[] = []
    let reserved: Set<unknown> | undefined
    const seen = new Set<string>()
    for (const item of raw) {
      const record = isRecord(item) ? read(item) : null
      if (!record) {
        report(group, 'dropped')
        continue
      }
      if (!isText(record.id) || !record.id.trim() || seen.has(record.id)) {
        report(group, 'repaired')
        // Only a backup with broken ids needs to reserve ids further down the list.
        reserved ??= new Set(raw.filter(isRecord).map(item => item.id))
        let id = newId()
        while (reserved.has(id) || seen.has(id)) id = newId()
        record.id = id
      }
      seen.add(record.id)
      result.push(record)
    }
    return result
  }

  const timestamps = { createdAt: isTime, updatedAt: isTime }
  const dateDefaults = (raw: Raw) => ({ createdAt: 0, updatedAt: isTime(raw.createdAt) ? raw.createdAt : 0 })
  const isBoolean = (v: unknown) => typeof v === 'boolean'
  const nullableTime = (v: unknown) => v === null || isTime(v)
  const ideaFields = {
    ...timestamps, tags: (v: unknown) => Array.isArray(v) && v.every(isText),
    pinned: isBoolean, pinnedAt: nullableTime,
  }
  const taskFields = {
    ...timestamps, done: isBoolean, completedAt: nullableTime, dueDate: isDueDate, priority: isPriority,
  }

  const readIdea = (raw: Raw): Idea | null => {
    const text = raw.text
    if (!isText(text)) return null
    if (raw.images !== undefined && !validArray(raw.images, isIdeaImage, MAX_IDEA_IMAGES)) {
      report('ideas', 'repaired')
      const images = Array.isArray(raw.images) ? raw.images.filter(isIdeaImage).slice(0, MAX_IDEA_IMAGES) : []
      raw = { ...raw, images }
    }
    if (raw.drawing !== undefined && !validArray(raw.drawing, isStroke)) {
      report('ideas', 'repaired')
      const drawing = Array.isArray(raw.drawing) ? raw.drawing.filter(isStroke) : []
      raw = { ...raw, drawing }
    }
    if (!text.trim() && !(Array.isArray(raw.images) && raw.images.length) &&
      !(Array.isArray(raw.drawing) && raw.drawing.length)) return null
    return fields<Idea>(raw, 'ideas', {
      ...dateDefaults(raw), tags: [], pinned: false, pinnedAt: raw.pinned ? dateDefaults(raw).updatedAt : null,
    }, ideaFields)
  }

  const readTask = (raw: Raw): Task | null => {
    if (!isText(raw.title) || !raw.title.trim()) return null
    return fields<Task>(raw, 'tasks', {
      ...dateDefaults(raw), done: false, completedAt: raw.done ? dateDefaults(raw).updatedAt : null,
      dueDate: null, priority: 'normal',
    }, taskFields)
  }

  const readGoal = (raw: Raw): Goal | null => {
    if (!isText(raw.title) || !raw.title.trim()) return null
    return fields<Goal>({ ...raw, tasks: records(raw.tasks, 'tasks', readTask) }, 'goals', {
      ...dateDefaults(raw), why: '', domain: 'life', dueDate: null,
    }, { ...timestamps, why: isText, domain: isDomain, dueDate: isDueDate, order: isOptionalTime })
  }

  const optionalText = (v: unknown) => v === undefined || v === '' || isText(v)

  /* 用户写下的火种卡：只保留认得出来的字段，缺的用空串补。内置卡不在这里，
     它们仍随代码发布，被移走时只记 id。 */
  const readFireCard = (raw: Raw): FireCard | null => {
    const theme = isText(raw.theme) && raw.theme.trim() ? raw.theme.trim() : '启动'
    if (raw.kind === 'method') {
      if (!isText(raw.title) || !raw.title.trim()) return null
      return fields<FireMethodCard>(raw, 'fireCards', {
        ...dateDefaults(raw), theme, summary: '', practice: '', evidence: '', citation: '',
        sourceUrl: '', sourceLabel: '',
      }, {
        ...timestamps, theme: isText, summary: isText, practice: isText,
        evidence: isText, citation: isText, sourceUrl: optionalText, sourceLabel: optionalText,
      })
    }
    if (raw.kind === 'quote') {
      if (!isText(raw.body) || !raw.body.trim()) return null
      return fields<FireQuoteCard>(raw, 'fireCards', {
        ...dateDefaults(raw), theme, attribution: '', source: '', note: '', sourceUrl: '',
      }, {
        ...timestamps, theme: isText, body: isText, attribution: isText, source: isText,
        note: optionalText, sourceUrl: optionalText,
      })
    }
    return null
  }

  const readChatMessage = (raw: Raw): ChatMessage | null => {
    if ((raw.role !== 'user' && raw.role !== 'assistant') || !isText(raw.content) || !raw.content.trim()) return null
    return { id: raw.id as string, role: raw.role, content: raw.content }
  }

  const readChat = (raw: Raw): ChatConversation | null => {
    if (!Array.isArray(raw.messages) || raw.messages.length === 0) return null
    const messages = records(raw.messages, 'chats', readChatMessage)
    if (!messages.length || messages[0].role !== 'user') return null
    const chat: ChatConversation = { id: raw.id as string, messages }
    if (raw.source !== undefined) {
      const source = raw.source
      if (isRecord(source) && source.kind === 'idea' && isText(source.content)) {
        chat.source = { kind: 'idea', content: source.content }
      } else if (isRecord(source) && isText(source.title) && isText(source.content)) {
        chat.source = { title: source.title, content: source.content }
      } else report('chats', 'repaired')
    }
    return chat
  }

  const readTrash = (raw: Raw): TrashEntry | null => {
    let payload: Partial<TrashEntry>
    if (raw.kind === 'idea' && isRecord(raw.idea)) {
      const idea = readIdea(raw.idea)
      if (!idea || !isText(idea.id) || !idea.id.trim()) return null
      payload = { idea }
    } else if (raw.kind === 'goal' && isRecord(raw.goal)) {
      const goal = readGoal(raw.goal)
      if (!goal || !isText(goal.id) || !goal.id.trim()) return null
      payload = { goal }
    } else if (raw.kind === 'task' && isRecord(raw.task) && isRecord(raw.task.task)) {
      const task = readTask(raw.task.task)
      if (!task || !isText(task.id) || !task.id.trim() || !isText(raw.task.goalId) || !raw.task.goalId) return null
      payload = { task: fields({ ...raw.task, task }, 'trash', { goalTitle: '' }, { goalTitle: isText }) }
    } else {
      return null
    }
    const entry = fields<TrashEntry>({ ...raw, ...payload }, 'trash',
      { deletedAt: 0, size: 0 }, { deletedAt: isTime, size: (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 })
    if (entry.size === 0 && changes) entry.size = measureTrashEntry(entry)
    return entry
  }

  const favorites = new Set<string>()
  if (Array.isArray(value.favorites)) {
    for (const item of value.favorites) {
      if (!isText(item) || favorites.has(item)) report('favorites', 'dropped')
      else favorites.add(item)
    }
  } else if (!legacy || value.favorites !== undefined) report('favorites', 'repaired')

  const fireHidden: string[] = []
  if (Array.isArray(value.fireHidden)) {
    const seen = new Set<string>()
    for (const item of value.fireHidden) {
      if (!isText(item) || !item.trim() || seen.has(item)) report('fireHidden', 'dropped')
      else {
        seen.add(item)
        fireHidden.push(item)
      }
    }
  } else if (value.fireHidden !== undefined) report('fireHidden', 'repaired')

  const defaults = defaultPreferences()
  const rawPrefs = isRecord(value.prefs) ? { ...value.prefs } : {}
  if (rawPrefs.goalSort === 'due') rawPrefs.goalSort = 'newest'
  const prefs = fields<Preferences>(rawPrefs, 'preferences', { ...defaults }, {
    apiKey: isText,
    model: (v) => v === POLISH_MODEL.id || v === 'deepseek-v4-pro',
    theme: (v) => v === 'system' || v === 'light' || v === 'dark',
    ideaSort: (v) => v === 'recent' || v === 'oldest',
    ideaLayout: (v) => v === undefined || v === 'grid' || v === 'list',
    goalSort: (v) => v === 'newest' || v === 'progress' || v === 'manual',
    showGoalProgress: (v) => v === undefined || typeof v === 'boolean',
  })
  prefs.showGoalProgress ??= defaults.showGoalProgress
  // Keep the v1 snapshot shape and migrate the previous selectable model in place.
  prefs.model = POLISH_MODEL.id

  return {
    version: 1,
    ideas: records(value.ideas, 'ideas', readIdea),
    goals: records(value.goals, 'goals', readGoal),
    favorites: [...favorites],
    trash: records(value.trash, 'trash', readTrash),
    fireCards: records(value.fireCards, 'fireCards', readFireCard),
    fireHidden,
    chats: records(value.chats === undefined ? [] : value.chats, 'chats', readChat),
    prefs,
  }
}

export function decodeLocalData(value: unknown): AppData {
  return decode(value)
}

export function decodeBackupData(value: unknown): { data: AppData; changes: BackupChanges } {
  const changes: BackupChanges = {}
  return { data: decode(value, changes), changes }
}
