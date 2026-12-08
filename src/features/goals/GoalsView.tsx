import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { AddButton } from '../../components/AddButton'
import { Button } from '../../components/Button'
import { ChoiceSheet } from '../../components/ChoiceSheet'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { useToast } from '../../components/Toast'
import { DOMAINS, GOAL_SORTS } from '../../lib/domains'
import { focusItem, taskElementId } from '../../lib/itemFocus'
import { useApp } from '../../lib/store'
import { useTrashAction } from '../../lib/useTrashAction'
import { newId } from '../../lib/utils'
import type { DomainKey, Goal, GoalSort, Task } from '../../lib/types'
import type { ItemLocation } from '../../lib/useHashRoute'
import { GoalCard } from './GoalCard'
import { GoalEditorSheet } from './GoalEditorSheet'
import { SortableGoalList } from './SortableGoalList'
import { TaskEditorSheet } from './TaskEditorSheet'
import { groupGoals } from './taskUtils'
import { useTaskInputViewport } from './useTaskInputViewport'
import { cx } from '../../lib/utils'

type GoalEditorState = { mode: 'create' } | { mode: 'edit'; goal: Goal } | null
type TaskEditorState = { goal: Goal; task: Task } | null

// Same rhythm as the thoughts list: render a first screenful, let the rest
// arrive on request instead of mounting every goal card up front.
const PAGE_SIZE = 30
export function GoalsView({ item }: { item?: ItemLocation }) {
  const { data, dispatch, getData } = useApp()
  const { showToast } = useToast()
  const viewRef = useTaskInputViewport()
  const [completedOpen, setCompletedOpen] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const [domainFilter, setDomainFilter] = useState<DomainKey | null>(null)
  const [goalEditor, setGoalEditor] = useState<GoalEditorState>(null)
  const [goalEditorOpen, setGoalEditorOpen] = useState(false)
  const [goalEditorSession, setGoalEditorSession] = useState(0)
  const [taskEditor, setTaskEditor] = useState<TaskEditorState>(null)
  const [taskEditorOpen, setTaskEditorOpen] = useState(false)
  const [taskEditorSession, setTaskEditorSession] = useState(0)
  const [newGoalId, setNewGoalId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const { active: sortedActive, completed: sortedCompleted } = useMemo(
    () => groupGoals(data.goals, data.prefs.goalSort),
    [data.goals, data.prefs.goalSort],
  )

  const visibleActive = useMemo(
    () => (domainFilter ? sortedActive.filter((goal) => goal.domain === domainFilter) : sortedActive),
    [domainFilter, sortedActive],
  )
  const visibleCompleted = useMemo(
    () =>
      domainFilter ? sortedCompleted.filter((goal) => goal.domain === domainFilter) : sortedCompleted,
    [domainFilter, sortedCompleted],
  )
  const shownActive = useMemo(
    () => visibleActive.slice(0, visibleCount),
    [visibleActive, visibleCount],
  )
  const shownCompleted = useMemo(
    () => visibleCompleted.slice(0, visibleCount),
    [visibleCompleted, visibleCount],
  )

  const availableDomains = useMemo(() => {
    const used = new Set(data.goals.map((goal) => goal.domain))
    return DOMAINS.filter((domain) => used.has(domain.key))
  }, [data.goals])

  const currentSort = GOAL_SORTS.find((item) => item.value === data.prefs.goalSort) ?? GOAL_SORTS[0]

  useLayoutEffect(() => {
    if (!item) return
    const active = sortedActive.findIndex((goal) => goal.id === item.id)
    const completed = sortedCompleted.findIndex((goal) => goal.id === item.id)
    const index = Math.max(active, completed)
    if (index < 0) return
    setDomainFilter(null)
    if (completed >= 0) setCompletedOpen(true)
    setVisibleCount((count) => Math.max(count, index + 1))
    const frame = window.requestAnimationFrame(() => {
      const goalId = `goal-${item.id}`
      focusItem(item.taskId ? taskElementId(item.id, item.taskId) : goalId, goalId)
    })
    return () => window.cancelAnimationFrame(frame)
    // Reveal once per navigation; later edits must leave the user's filters alone.
  }, [item])

  useEffect(() => {
    if (!newGoalId) return
    // Make sure a newly created goal is inside the rendered window before we
    // scroll to it (its sort position can put it past the first page).
    const index = sortedActive.findIndex((goal) => goal.id === newGoalId)
    if (index >= 0) setVisibleCount((count) => (count > index ? count : index + 1))
    const scrollTimer = window.setTimeout(() => {
      document
        .getElementById(`goal-${newGoalId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setNewGoalId(null)
    }, 140)
    return () => window.clearTimeout(scrollTimer)
  }, [newGoalId, sortedActive])

  const editGoalObject =
    goalEditor?.mode === 'edit'
      ? (data.goals.find((goal) => goal.id === goalEditor.goal.id) ?? goalEditor.goal)
      : null
  const taskGoal = taskEditor
    ? (data.goals.find((goal) => goal.id === taskEditor.goal.id) ?? taskEditor.goal)
    : null
  const taskObject = taskGoal?.tasks.find((task) => task.id === taskEditor?.task.id) ?? taskEditor?.task ?? null

  const openNewGoal = () => {
    setGoalEditor({ mode: 'create' })
    setGoalEditorSession((session) => session + 1)
    setGoalEditorOpen(true)
  }

  const chooseDomain = (next: DomainKey | null) => {
    setDomainFilter(next)
    setVisibleCount(PAGE_SIZE)
  }

  const openEditGoal = useCallback((goal: Goal) => {
    setGoalEditor({ mode: 'edit', goal })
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
    (goalId: string, title: string, dueDate: string | null) => {
      const now = Date.now()
      const task: Task = {
        id: newId(),
        title,
        done: false,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        dueDate,
        priority: 'normal',
      }
      return dispatch({ type: 'task/add', goalId, task })
    },
    [dispatch],
  )

  const saveGoal = (values: {
    title: string
    why: string
    domain: DomainKey
    dueDate: string | null
  }) => {
    if (goalEditor?.mode === 'create') {
      const now = Date.now()
      // A fresh goal sits on top of a hand-arranged list, exactly where the
      // "newest first" sort would have put it.
      let order = now
      for (const goal of data.goals) order = Math.max(order, goal.order ?? goal.createdAt)
      const goal: Goal = {
        id: newId(),
        title: values.title,
        why: values.why,
        domain: values.domain,
        dueDate: values.dueDate,
        createdAt: now,
        updatedAt: now,
        order: order + 1,
        tasks: [],
      }
      if (!dispatch({ type: 'goal/add', goal })) return
      setDomainFilter(null)
      setVisibleCount(PAGE_SIZE)
      setNewGoalId(goal.id)
      showToast('目标已立下，先写下第一步')
    } else if (editGoalObject) {
      if (!dispatch({
        type: 'goal/update',
        id: editGoalObject.id,
        patch: {
          title: values.title,
          why: values.why,
          domain: values.domain,
          dueDate: values.dueDate,
        },
      })) return
      if (domainFilter && values.domain !== domainFilter) chooseDomain(null)
    }
    setGoalEditorOpen(false)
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
      onEdit={openEditGoal}
      onToggleTask={toggleTask}
      onEditTask={openTaskEditor}
      onAddTask={addTask}
    />
  )

  /* The drag only knows the cards on screen; the filter and the paging decide
     what they mean in the full list. A card dropped after the last visible one
     lands before the next goal that is still waiting to be shown, so it never
     jumps past everything. */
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

  const emptyAfterFilter = data.goals.length > 0 && visibleActive.length === 0 && visibleCompleted.length === 0

  return (
    <div className="goals-view" ref={viewRef}>
      <div className="section-heading">
        <h1>全部目标</h1>
        <div className="section-actions">
          {data.goals.length > 0 && (
            <button type="button" className="sort-trigger" onClick={() => setSortOpen(true)}
              aria-label={`排序方式：${currentSort.label}`} aria-haspopup="dialog" title={`排序方式：${currentSort.label}`}>
              <Icon name="sort" size={18} />
            </button>
          )}
          <AddButton label="新增目标" onClick={openNewGoal} />
        </div>
      </div>

      {availableDomains.length > 1 ? (
        <div className="filter-strip" aria-label="按类别筛选目标">
          <button
            type="button"
            className={domainFilter === null ? 'filter-chip is-active' : 'filter-chip'}
            onClick={() => chooseDomain(null)}
            aria-pressed={domainFilter === null}
          >
            全部
          </button>
          {availableDomains.map((domain) => (
            <button
              type="button"
              key={domain.key}
              className={cx(
                'filter-chip',
                `domain-${domain.key}`,
                domainFilter === domain.key && 'is-active',
              )}
              onClick={() => chooseDomain(domainFilter === domain.key ? null : domain.key)}
              aria-pressed={domainFilter === domain.key}
            >
              <span className="domain-dot" />
              {domain.label}
            </button>
          ))}
        </div>
      ) : null}

      {!data.goals.length ? (
        <EmptyState
          icon="target"
          title="还没有目标"
          body="新增目标，再把它拆成任务。"
        />
      ) : emptyAfterFilter ? (
        <EmptyState
          icon="target"
          title="这一类里还没有目标"
          body="选择其他类别或查看全部目标。"
          compact
        >
          <Button variant="secondary" onClick={() => chooseDomain(null)}>
            查看全部目标
          </Button>
        </EmptyState>
      ) : (
        <>
          {visibleActive.length ? (
            <>
              <SortableGoalList manual={data.prefs.goalSort === 'manual'} items={shownActive} onReorder={reorderGoals}>
                {renderGoal}
              </SortableGoalList>
              {visibleActive.length > shownActive.length ? (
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
                <span className="achieved-hint">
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
                  {visibleCompleted.length > shownCompleted.length ? (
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
        mode={goalEditor?.mode ?? 'create'}
        goal={editGoalObject}
        initialDomain={domainFilter ?? 'life'}
        onClose={() => setGoalEditorOpen(false)}
        onSave={saveGoal}
        onRequestDelete={deleteGoal}
      />

      <TaskEditorSheet
        key={`task-editor-${taskEditorSession}`}
        open={taskEditorOpen}
        goal={taskGoal}
        task={taskObject}
        onClose={() => setTaskEditorOpen(false)}
        onSave={(values) => {
          if (!taskGoal || !taskObject) return
          if (!dispatch({
            type: 'task/update',
            goalId: taskGoal.id,
            taskId: taskObject.id,
            patch: values,
          })) return
          setTaskEditorOpen(false)
        }}
        onRequestDelete={deleteTask}
      />

      <ChoiceSheet<GoalSort>
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        title="目标排序"
        titleId="goal-sort-title"
        options={GOAL_SORTS}
        value={data.prefs.goalSort}
        onChange={(value) => {
          dispatch({ type: 'prefs/update', patch: { goalSort: value } })
          /* Choosing to arrange the list by hand is the only place the gesture
             gets announced; every other road into it is the gesture itself. */
          if (value === 'manual') showToast('长按或拖动卡片调整顺序', { duration: 3600 })
        }}
      />

    </div>
  )
}
