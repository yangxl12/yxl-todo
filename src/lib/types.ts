import type { DeepSeekModel } from './models'
export type { DeepSeekModel } from './models'

export type DomainKey = 'work' | 'study' | 'health' | 'life' | 'create'
export type Priority = 'high' | 'normal' | 'low'
export type IdeaSort = 'recent' | 'oldest'
export type GoalSort = 'newest' | 'progress' | 'manual'
export type ThemeMode = 'system' | 'light' | 'dark'

export interface DrawingStroke {
  tool: 'pen' | 'marker' | 'highlighter'
  color: string
  width: number
  /** Repeated x, y, pressure triples in drawing coordinates. */
  points: number[]
}

export interface Idea {
  id: string
  text: string
  images?: string[]
  drawing?: DrawingStroke[]
  tags: string[]
  pinned: boolean
  pinnedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface Task {
  id: string
  title: string
  done: boolean
  createdAt: number
  updatedAt: number
  completedAt: number | null
  completionId?: string | null
  dueDate: string | null
  priority: Priority
}

export interface Goal {
  id: string
  title: string
  why: string
  domain: DomainKey
  dueDate: string | null
  createdAt: number
  updatedAt: number
  /** Weight for the hand-arranged order; bigger sits higher. Missing on older
   *  snapshots, where the creation stamp stands in for it. */
  order?: number
  tasks: Task[]
}

export interface Preferences {
  apiKey: string
  model: DeepSeekModel
  theme: ThemeMode
  ideaSort: IdeaSort
  ideaLayout?: 'grid' | 'list'
  goalSort: GoalSort
  showGoalProgress: boolean
}

/* 火种页里由用户自己写的卡片。内置内容仍留在代码里，这里只存用户新增的，
   以及被移走的内置卡 id —— 这样内置内容改版时不会和存档打架。 */
export interface FireMethodCard {
  id: string
  kind: 'method'
  theme: string
  title: string
  summary: string
  practice: string
  evidence: string
  citation: string
  sourceUrl?: string
  sourceLabel?: string
  createdAt: number
  updatedAt: number
}

export interface FireQuoteCard {
  id: string
  kind: 'quote'
  theme: string
  body: string
  attribution: string
  source: string
  note?: string
  sourceUrl?: string
  createdAt: number
  updatedAt: number
}

export type FireCard = FireMethodCard | FireQuoteCard

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

export interface FireChatSource {
  kind?: 'fire'
  title: string
  content: string
}

export interface IdeaChatSource {
  kind: 'idea'
  content: string
}

export interface ChatConversation {
  id: string
  source?: FireChatSource | IdeaChatSource
  messages: ChatMessage[]
}

export type TrashKind = 'idea' | 'goal' | 'task'
export type TrashTarget =
  | { kind: 'idea'; id: string }
  | { kind: 'goal'; id: string }
  | { kind: 'task'; goalId: string; id: string }

/**
 * One deleted thing, kept whole so restoring never has to rebuild it. `size`
 * is the entry's own approximate footprint, so the list can stay under its
 * byte budget without serialising everything on every render.
 */
export interface TrashEntry {
  id: string
  kind: TrashKind
  deletedAt: number
  size: number
  idea?: Idea
  goal?: Goal
  task?: { goalId: string; goalTitle: string; task: Task }
}

export interface AppData {
  version: 1
  ideas: Idea[]
  goals: Goal[]
  favorites: string[]
  trash: TrashEntry[]
  /** 用户自己写的火种卡，最新在前。 */
  fireCards: FireCard[]
  /** 被移走的内置火种卡 id，可按「全部放回」还原。 */
  fireHidden: string[]
  chats: ChatConversation[]
  prefs: Preferences
}

export interface ComposerDraft {
  text: string
  tags: string[]
  updatedAt: number
}

export type AppAction =
  | { type: 'idea/add'; idea: Idea }
  | { type: 'idea/update'; id: string; patch: Partial<Pick<Idea, 'text' | 'tags' | 'images' | 'drawing'>> }
  | { type: 'idea/togglePin'; id: string }
  | { type: 'idea/undoAdd'; idea: Idea }
  | { type: 'chat/add'; chat: ChatConversation }
  | { type: 'chat/append'; id: string; after: string; message: ChatMessage }
  | { type: 'chat/remove'; id: string }
  | { type: 'goal/add'; goal: Goal }
  | { type: 'goal/update'; id: string; patch: Partial<Pick<Goal, 'title' | 'why'>>; checklist?: { tasks: Task[]; trashId: string } }
  | { type: 'goal/reorder'; id: string; beforeId: string | null }
  | { type: 'task/add'; goalId: string; task: Task }
  | { type: 'task/update'; goalId: string; taskId: string; patch: Partial<Pick<Task, 'title' | 'priority'>> }
  | { type: 'task/toggle'; goalId: string; taskId: string; completionId: string }
  | { type: 'task/undoComplete'; goalId: string; taskId: string; completionId: string }
  | { type: 'prefs/update'; patch: Partial<Preferences> }
  | { type: 'favorite/toggle'; id: string }
  | { type: 'fire/add'; card: FireCard }
  | { type: 'fire/remove'; id: string }
  | { type: 'fire/hide'; id: string }
  | { type: 'fire/unhide'; id: string }
  | { type: 'fire/restoreHidden' }
  | { type: 'trash/delete'; target: TrashTarget; entryId: string }
  | { type: 'trash/restore'; entryId: string }
  | { type: 'trash/purge'; entryId: string }
  | { type: 'trash/clear' }
