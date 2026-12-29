import type { GoalSort, IdeaSort, Priority } from './types'

export const PRIORITIES: Array<{ value: Priority; label: string }> = [
  { value: 'high', label: '要紧' },
  { value: 'normal', label: '寻常' },
  { value: 'low', label: '从容' },
]

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: '要紧',
  normal: '寻常',
  low: '从容',
}

export const IDEA_SORTS: Array<{ value: IdeaSort; label: string; hint: string }> = [
  { value: 'recent', label: '最近有动', hint: '刚写过或改过的在前' },
  { value: 'oldest', label: '最早落笔', hint: '按第一次记下的时间排' },
]

export const GOAL_SORTS: Array<{ value: GoalSort; label: string; hint: string }> = [
  { value: 'manual', label: '我自己排', hint: '长按拖动，或聚焦卡片后按 Alt + ↑/↓ 调整顺序' },
  { value: 'newest', label: '新建在前', hint: '最近立下的目标先看见' },
  { value: 'progress', label: '进展优先', hint: '离完成更近的在前' },
]
