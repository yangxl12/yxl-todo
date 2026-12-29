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
}

/** One pass over a goal's tasks; cards and sorting both read from this. */
export function goalStats(goal: Goal): GoalStats {
  const total = goal.tasks.length
  let done = 0
  for (const task of goal.tasks) {
    if (task.done) done += 1
  }
  return {
    total,
    done,
    complete: total > 0 && done === total,
    progress: total ? done / total : 0,
  }
}

export function latestCompletion(goal: Goal): number {
  let latest = goal.createdAt
  for (const task of goal.tasks) {
    const completedAt = task.completedAt ?? 0
    if (completedAt > latest) latest = completedAt
  }
  return latest
}

export function goalTaskCounts(goals: Goal[]): { total: number; done: number } {
  let total = 0
  let done = 0
  for (const goal of goals) {
    total += goal.tasks.length
    for (const task of goal.tasks) {
      if (task.done) done += 1
    }
  }
  return { total, done }
}

function sortActiveGoals(
  goals: Goal[],
  sort: GoalSort,
  stats: Map<string, GoalStats>,
): Goal[] {
  const progressOf = (goal: Goal) => stats.get(goal.id)?.progress ?? 0
  // A goal the reader has never dragged has no weight of its own, so it keeps
  // the newest-first place it was given at creation.
  const weightOf = (goal: Goal) => goal.order ?? goal.createdAt
  return [...goals].sort((a, b) => {
    if (sort === 'manual') {
      const diff = weightOf(b) - weightOf(a)
      return diff !== 0 ? diff : b.createdAt - a.createdAt
    }
    if (sort === 'progress') {
      const diff = progressOf(b) - progressOf(a)
      if (diff !== 0) return diff
      return b.createdAt - a.createdAt
    }
    return b.createdAt - a.createdAt
  })
}

export function groupGoals(goals: Goal[], sort: GoalSort) {
  const active: Goal[] = []
  const completed: Goal[] = []
  const stats = new Map<string, GoalStats>()
  const completion = new Map<string, number>()
  for (const goal of goals) {
    const entry = goalStats(goal)
    stats.set(goal.id, entry)
    if (entry.complete) {
      completed.push(goal)
      completion.set(goal.id, latestCompletion(goal))
    } else active.push(goal)
  }
  completed.sort((a, b) => (completion.get(b.id) ?? 0) - (completion.get(a.id) ?? 0))
  return { active: sortActiveGoals(active, sort, stats), completed }
}
