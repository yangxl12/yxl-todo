import type { Goal, GoalSort, Task } from '../../lib/types'
import { newId } from '../../lib/utils'

export type ChecklistItem = Pick<Task, 'id' | 'title' | 'done'>

export function createTask({ id, title, done }: ChecklistItem, now: number): Task {
  return {
    id, title, done, priority: 'normal', dueDate: null, createdAt: now, updatedAt: now,
    completedAt: done ? now : null, completionId: done ? newId() : null,
  }
}

export function saveChecklist(items: ChecklistItem[], original: Task[], now: number): Task[] {
  const previous = new Map(original.map(task => [task.id, task]))
  const tasks: Task[] = []
  for (const item of items) {
    const title = item.title.trim()
    if (!title) continue
    const old = previous.get(item.id)
    if (!old) {
      tasks.push(createTask({ ...item, title }, now))
    } else if (old.done !== item.done) {
      tasks.push({
        ...old, title, done: item.done, updatedAt: now,
        completedAt: item.done ? now : null, completionId: item.done ? newId() : null,
      })
    } else {
      tasks.push(old.title === title ? old : { ...old, title, updatedAt: now })
    }
  }
  return tasks
}

export interface GoalStats {
  total: number
  done: number
  complete: boolean
  progress: number
  latest: number
}

// Task edits replace their goal. Unaffected cards keep the same object and
// can reuse counts during sorting and rendering.
const statsByGoal = new WeakMap<Goal, GoalStats>()

export function goalStats(goal: Goal): GoalStats {
  const cached = statsByGoal.get(goal)
  if (cached) return cached
  const total = goal.tasks.length
  let done = 0
  let latest = goal.createdAt
  for (const task of goal.tasks) {
    if (task.done) done++
    latest = Math.max(latest, task.completedAt ?? 0)
  }
  const stats = { total, done, latest, complete: total > 0 && done === total, progress: total ? done / total : 0 }
  statsByGoal.set(goal, stats)
  return stats
}

export function goalTaskCounts(goals: Goal[]): { total: number; done: number } {
  let total = 0
  let done = 0
  for (const goal of goals) {
    const stats = goalStats(goal)
    total += stats.total
    done += stats.done
  }
  return { total, done }
}

export function groupGoals(goals: Goal[], sort: GoalSort) {
  const active: Goal[] = []
  const completed: Goal[] = []
  for (const goal of goals) {
    if (goalStats(goal).complete) completed.push(goal)
    else active.push(goal)
  }
  completed.sort((a, b) => goalStats(b).latest - goalStats(a).latest)
  active.sort((a, b) => {
    if (sort === 'manual') {
      const diff = (b.order ?? b.createdAt) - (a.order ?? a.createdAt)
      if (diff !== 0) return diff
    }
    if (sort === 'progress') {
      const diff = goalStats(b).progress - goalStats(a).progress
      if (diff !== 0) return diff
    }
    return b.createdAt - a.createdAt
  })
  return { active, completed }
}
