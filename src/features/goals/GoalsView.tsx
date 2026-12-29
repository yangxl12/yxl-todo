import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useState, type Ref } from 'react'
import { Button } from '../../components/Button'
import { CollectionActions } from '../../components/CollectionActions'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { PageFilter } from '../../components/PageFilter'
import { useToast } from '../../components/Toast'
import { GOAL_SORTS } from '../../lib/domains'
import { focusItem, taskElementId } from '../../lib/itemFocus'
import { useApp } from '../../lib/store'
import { useProgressiveCount } from '../../lib/useProgressiveCount'
import { useTrashAction } from '../../lib/useTrashAction'
import { cx, newId } from '../../lib/utils'
import type { Goal, Task } from '../../lib/types'
import type { ItemLocation } from '../../lib/useHashRoute'
import { GoalCard } from './GoalCard'
import { GoalEditorSheet } from './GoalEditorSheet'
import { SortableGoalList } from './SortableGoalList'
import { TaskEditorSheet } from './TaskEditorSheet'
import { createTask, goalStats, groupGoals, saveChecklist, type ChecklistItem } from './taskUtils'
import { useTaskInputViewport } from './useTaskInputViewport'

type TaskEditorState = { goal: Goal; task: Task } | null

// Same rhythm as the thoughts list: render a first screenful, let the rest
// arrive on request instead of mounting every goal card up front.
const PAGE_SIZE = 30
export default function GoalsView({ item, addRef }: { item?: ItemLocation; addRef: Ref<() => void> }) {
  const { data, dispatch, getData } = useApp()
  const { showToast } = useToast()
  const viewRef = useTaskInputViewport()
  const [completedOpen, setCompletedOpen] = useState(false)
  const [goalEditor, setGoalEditor] = useState<Goal | null>(null)
  const [goalEditorOpen, setGoalEditorOpen] = useState(false)
  const [goalEditorSession, setGoalEditorSession] = useState(0)
  const [taskEditor, setTaskEditor] = useState<TaskEditorState>(null)
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [taskEditorSession, setTaskEditorSession] = useState(0)
  const [newGoalId, setNewGoalId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const { active: visibleActive, completed: visibleCompleted } = useMemo(
    () => groupGoals(data.goals, data.prefs.goalSort),
    [data.goals, data.prefs.goalSort],
  )

  // A deep link or newly added goal needs its row in the layout before focus.
  const renderedCount = useProgressiveCount(Math.min(visibleCount, visibleActive.length), 4, Boolean(item || newGoalId))
  const completedCount = useProgressiveCount(completedOpen ? Math.min(visibleCount, visibleCompleted.length) : 0, 4, Boolean(item || newGoalId))
  const shownActive = useMemo(
    () => visibleActive.slice(0, renderedCount),
    [visibleActive, renderedCount],
  )
  const shownCompleted = useMemo(
    () => visibleCompleted.slice(0, completedCount),
    [visibleCompleted, completedCount],
  )

  useLayoutEffect(() => {
    if (!item) return
    const active = visibleActive.findIndex((goal) => goal.id === item.id)
    const completed = visibleCompleted.findIndex((goal) => goal.id === item.id)
    const index = Math.max(active, completed)
    if (index < 0) return
    if (completed >= 0) setCompletedOpen(true)
    setVisibleCount((count) => Math.max(count, index + 1))
    const frame = window.requestAnimationFrame(() => {
      const goalId = `goal-${item.id}`
      focusItem(item.taskId ? taskElementId(item.id, item.taskId) : goalId, goalId)
    })
    return () => window.cancelAnimationFrame(frame)
    // Reveal once per navigation.
  }, [item])

  useEffect(() => {
    if (!newGoalId) return
    // Make sure a newly created goal is inside the rendered window before we
    // scroll to it (its sort position can put it past the first page).
    const index = Math.max(
      visibleActive.findIndex((goal) => goal.id === newGoalId),
      visibleCompleted.findIndex((goal) => goal.id === newGoalId),
    )
    if (index >= 0) setVisibleCount((count) => (count > index ? count : index + 1))
    const scrollTimer = window.setTimeout(() => {
      document
        .getElementById(`goal-${newGoalId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setNewGoalId(null)
    }, 140)
    return () => window.clearTimeout(scrollTimer)
  }, [newGoalId, visibleActive, visibleCompleted])

  const openNewGoal = useCallback(() => {
    setGoalEditor(null)
    setGoalEditorSession((session) => session + 1)
    setGoalEditorOpen(true)
  }, [])
  useImperativeHandle(addRef, () => openNewGoal, [openNewGoal])

  const openEditGoal = useCallback((goal: Goal) => {
    setGoalEditor(goal)
    setGoalEditorSession((session) => session + 1)
    setGoalEditorOpen(true)
  }, [])

  const openTaskEditor = useCallback((goalId: string, task: Task) => {
    const goal = getData().goals.find((item) => item.id === goalId)
    if (!goal) return
    setTaskEditor({ goal, task })
    setTaskEditorSession((session) => session + 1)
    setTaskEditorOpen(true)
  }, [getData])

  const toggleTask = useCallback(
    (goalId: string, taskId: string) => {
      const goal = getData().goals.find((entry) => entry.id === goalId)
      const task = goal?.tasks.find((entry) => entry.id === taskId)
      if (!goal || !task) return
      const completionId = newId()
      const completing = !task.done
      const willComplete =
        completing &&
        goal.tasks.length > 0 &&
        goal.tasks.every((entry) => (entry.id === taskId ? true : entry.done))
      if (!dispatch({ type: 'task/toggle', goalId, taskId, completionId })) return
      if (completing) {
        showToast(willComplete ? `「${goal.title}」走完了` : '完成了一步', {
          actionLabel: '撤回',
          duration: willComplete ? 6500 : 4200,
          onAction: () => dispatch({ type: 'task/undoComplete', goalId, taskId, completionId }),
        })
      }
    },
    [dispatch, getData, showToast],
  )

  const addTask = useCallback(
    (goalId: string, title: string) => {
      const task = createTask({ id: newId(), title, done: false }, Date.now())
      return dispatch({ type: 'task/add', goalId, task })
    },
    [dispatch],
  )

  const saveGoal = (title: string, why: string, items: ChecklistItem[]) => {
    const now = Date.now()
    const tasks = saveChecklist(items, goalEditor?.tasks ?? [], now)
    const complete = tasks.length > 0 && tasks.every(task => task.done)
    if (!goalEditor) {
      let order = now
      for (const goal of data.goals) order = Math.max(order, goal.order ?? goal.createdAt)
      const goal: Goal = {
        id: newId(), title, why, tasks, createdAt: now, updatedAt: now, order: order + 1,
        // Keep new records readable by older v1 clients.
        domain: 'life', dueDate: null,
      }
      if (!dispatch({ type: 'goal/add', goal })) return false
      setVisibleCount(PAGE_SIZE)
      setNewGoalId(goal.id)
      showToast(complete ? '目标已达成' : '目标已添加')
    } else {
      const changed = tasks.length !== goalEditor.tasks.length ||
        tasks.some((task, index) => task !== goalEditor.tasks[index])
      if (changed || title !== goalEditor.title || why !== goalEditor.why) {
        if (!dispatch({
          type: 'goal/update', id: goalEditor.id, patch: { title, why },
          checklist: changed ? { tasks, trashId: newId() } : undefined,
        })) return false
        if (complete !== goalStats(goalEditor).complete) setNewGoalId(goalEditor.id)
        const kept = new Set(tasks.map(task => task.id))
        if (goalEditor.tasks.some(task => !kept.has(task.id))) showToast('任务已移入最近删除')
      }
    }
    if (complete) setCompletedOpen(true)
    setGoalEditorOpen(false)
    return true
  }

  const moveToTrash = useTrashAction()
  const deleteGoal = async (goal: Goal) => {
    const error = await moveToTrash({ kind: 'goal', id: goal.id })
    if (!error) setGoalEditorOpen(false)
    return error
  }

  const deleteTask = async (goal: Goal, task: Task) => {
    const error = await moveToTrash({ kind: 'task', goalId: goal.id, id: task.id })
    if (!error) setTaskEditorOpen(false)
    return error
  }

  const renderGoal = (goal: Goal) => (
    <GoalCard
      key={goal.id}
      goal={goal}
      showProgress={data.prefs.showGoalProgress}
      onEdit={openEditGoal}
      onToggleTask={toggleTask}
      onEditTask={openTaskEditor}
      onAddTask={addTask}
    />
  )

  // Drop before the next visible card so paginated goals keep their place.
  const reorderGoals = useCallback(
    (id: string, to: number) => {
      const others = visibleActive.filter((goal) => goal.id !== id)
      const beforeId = to < others.length ? others[to].id : null
      dispatch({ type: 'goal/reorder', id, beforeId })
      if (getData().prefs.goalSort !== 'manual') {
        dispatch({ type: 'prefs/update', patch: { goalSort: 'manual' } })
      }
    },
    [dispatch, getData, visibleActive],
  )

  return (
    <div className="goals-view" ref={viewRef}>
      <CollectionActions>
        <PageFilter
          title="目标排序"
          sort={{
            options: GOAL_SORTS,
            value: data.prefs.goalSort,
            onChange: (value) => {
              dispatch({ type: 'prefs/update', patch: { goalSort: value } })
              if (value === 'manual') showToast('长按或拖动卡片调整顺序', { duration: 3600 })
            },
          }}
        />
      </CollectionActions>

      {!data.goals.length ? (
        <EmptyState
          icon="target"
          title="还没有目标"
          body="写下想做的事，再拆成一步步的小任务。"
        >
          <Button variant="primary" icon="plus" onClick={openNewGoal}>新增目标</Button>
        </EmptyState>
      ) : (
        <>
          {visibleActive.length ? (
            <>
              <SortableGoalList manual={data.prefs.goalSort === 'manual'} items={shownActive} onReorder={reorderGoals}>
                {renderGoal}
              </SortableGoalList>
              {renderedCount >= PAGE_SIZE && visibleActive.length > shownActive.length ? (
                <div className="load-more">
                  <Button
                    variant="ghost"
                    iconAfter="chevronDown"
                    onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                  >
                    再看 {Math.min(PAGE_SIZE, visibleActive.length - shownActive.length)} 个目标
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}

          {visibleCompleted.length ? (
            <section className="achieved-section">
              <button
                type="button"
                className="achieved-toggle"
                onClick={() => setCompletedOpen((value) => !value)}
                aria-expanded={completedOpen}
              >
                <span className="achieved-title">
                  <span className="achieved-seal"><Icon name="check" size={15} /></span>
                  已达成
                </span>
                <span className="achieved-hint tabular">
                  {visibleCompleted.length}
                  <Icon
                    name="chevronDown"
                    size={15}
                    className={cx('chevron', completedOpen && 'is-up')}
                  />
                </span>
              </button>
              {completedOpen ? (
                <>
                  <div className="goal-list goal-list-completed">
                    {shownCompleted.map(renderGoal)}
                  </div>
                  {completedCount >= PAGE_SIZE && visibleCompleted.length > shownCompleted.length ? (
                    <div className="load-more">
                      <Button
                        variant="ghost"
                        iconAfter="chevronDown"
                        onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                      >
                        再看 {Math.min(PAGE_SIZE, visibleCompleted.length - shownCompleted.length)} 个已达成
                      </Button>
                    </div>
                  ) : null}
                </>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      <GoalEditorSheet
        key={`goal-editor-${goalEditorSession}`}
        open={goalEditorOpen}
        goal={goalEditor}
        onClose={() => setGoalEditorOpen(false)}
        onSave={saveGoal}
        onRequestDelete={deleteGoal}
      />

      <TaskEditorSheet
        key={`task-editor-${taskEditorSession}`}
        open={taskEditorOpen}
        goal={taskEditor?.goal ?? null}
        task={taskEditor?.task ?? null}
        onClose={() => setTaskEditorOpen(false)}
        onSave={(values) => {
          if (!taskEditor) return false
          if (!dispatch({
            type: 'task/update',
            goalId: taskEditor.goal.id,
            taskId: taskEditor.task.id,
            patch: values,
          })) return false
          setTaskEditorOpen(false)
          return true
        }}
        onRequestDelete={deleteTask}
      />
    </div>
  )
}
