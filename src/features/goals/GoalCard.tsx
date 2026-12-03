import { useCalendarDay } from '../../lib/calendarDay'
import { memo, useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { PRIORITY_LABEL } from '../../lib/domains'
import { addDays, formatDueDate, getDueTone, toDateKey } from '../../lib/date'
import type { Goal, Task } from '../../lib/types'
import { cx } from '../../lib/utils'
import { goalStats, orderTasks } from './taskUtils'

interface GoalCardProps {
  goal: Goal
  onEdit: (goal: Goal) => void
  onToggleTask: (goalId: string, taskId: string) => void
  onEditTask: (goalId: string, task: Task) => void
  onAddTask: (goalId: string, title: string, dueDate: string | null) => boolean
}

interface TaskRowProps {
  task: Task
  goalTitle: string
  onToggle: (task: Task) => void
  onEdit: (task: Task) => void
}

const TaskRow = memo(function TaskRow({ task, goalTitle, onToggle, onEdit }: TaskRowProps) {
  const today = useCalendarDay()
  const tone = getDueTone(task.dueDate, task.done, today)

  return (
    <li className={cx('task-row', task.done && 'is-done')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? `把「${task.title}」标为未完成` : `完成「${task.title}」`}
        className="task-check"
        onClick={() => onToggle(task)}
      >
        <Icon name="check" size={14} />
      </button>
      <div className="task-main">
        <button
          type="button"
          className="task-title"
          onClick={() => onEdit(task)}
          title={`编辑这一步：${goalTitle}`}
        >
          {task.title}
        </button>
        {!task.done && (task.dueDate || task.priority !== 'normal') ? (
          <span className="task-meta">
            {task.dueDate ? (
              <span className={cx('task-due', tone && `due-${tone}`)}>
                <Icon name="calendar" size={12} />
                {formatDueDate(task.dueDate, today)}
              </span>
            ) : null}
            {task.priority !== 'normal' ? (
              <span className={cx('task-priority', `priority-${task.priority}`)}>
                <Icon name="flag" size={11} />
                {PRIORITY_LABEL[task.priority]}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      <IconButton
        label={`编辑「${task.title}」`}
        icon="edit"
        size={15}
        subtle
        className="task-edit"
        onClick={() => onEdit(task)}
      />
    </li>
  )
})

export const GoalCard = memo(function GoalCard({
  goal,
  onEdit,
  onToggleTask,
  onEditTask,
  onAddTask,
}: GoalCardProps) {
  const [taskTitle, setTaskTitle] = useState('')
  const [schedule, setSchedule] = useState('')
  const [adding, setAdding] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { total, done, complete, progress } = goalStats(goal)

  // A goal with no steps keeps the input open: the card is the place to start,
  // so it should not need a tap before there is somewhere to type.
  const showAddForm = adding || total === 0

  // A quiet plus is enough until someone actually wants to type.
  useEffect(() => {
    if (adding) inputRef.current?.focus()
  }, [adding])

  // Done steps stay in place so ticking one never moves the row under the
  // finger; ordering ignores `done` for the same reason.
  const orderedTasks = orderTasks(goal.tasks)

  const today = useCalendarDay()
  const tone = getDueTone(goal.dueDate, complete, today)
  // Progress and due date are only worth a row once there is something to
  // report; a row with neither would just be a hole between the title and the
  // first step.
  const showMeter = progress > 0 || Boolean(goal.dueDate)

  const handleEdit = useCallback(() => onEdit(goal), [goal, onEdit])
  const handleToggleTask = useCallback(
    (task: Task) => onToggleTask(goal.id, task.id),
    [goal.id, onToggleTask],
  )
  const handleEditTask = useCallback(
    (task: Task) => onEditTask(goal.id, task),
    [goal.id, onEditTask],
  )

  const closeAdding = () => {
    setAdding(false)
    setSchedule('')
    setTaskTitle('')
  }

  const openAdding = () => {
    // A goal with no steps already shows the input, so the plus only puts the
    // caret back in it; everywhere else the plus brings the form out. Tapping
    // the card again never hides what was just typed — Escape and blur do.
    if (total === 0) {
      inputRef.current?.focus()
      return
    }
    setAdding(true)
  }

  const submitTask = (event?: FormEvent) => {
    event?.preventDefault()
    const cleaned = taskTitle.trim()
    if (!cleaned) {
      inputRef.current?.focus()
      return
    }
    const dueDate = schedule ? toDateKey(addDays(today, Number(schedule))) : null
    if (!onAddTask(goal.id, cleaned, dueDate)) return
    setSchedule('')
    setTaskTitle('')
    setAdding(true)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      submitTask()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeAdding()
    }
  }

  return (
    <article
      className={cx('goal-card', `domain-${goal.domain}`, complete && 'is-complete')}
      id={`goal-${goal.id}`}
    >
      <div className="goal-accent" aria-hidden="true" />
      <div className="goal-actions">
        <IconButton
          label={`为「${goal.title}」添加一步`}
          icon="plus"
          size={17}
          subtle
          className="goal-add-button"
          onClick={openAdding}
        />
        <IconButton
          label="编辑目标"
          icon="more"
          size={18}
          subtle
          className="goal-edit-button"
          onClick={handleEdit}
        />
      </div>
      <div className="goal-summary">
        <h3 className="goal-title">{goal.title}</h3>
        {goal.why ? <p className="goal-why">{goal.why}</p> : null}

        {showMeter ? (
          <div className="goal-meter">
            {progress > 0 && <span className="goal-progress-count">已完成 {done}/{total}</span>}
            {progress > 0 ? (
              /* An empty track reads as a rule under the title, so the bar
                 only appears once there is something to fill it. */
              <span className="goal-bar" aria-hidden="true">
                <span style={{ transform: `scaleX(${progress})` }} />
              </span>
            ) : null}
            {goal.dueDate ? (
              <span className={cx('goal-due', tone && `due-${tone}`)}>
                <Icon name="calendar" size={12} />
                {formatDueDate(goal.dueDate, today)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="goal-tasks">
        {orderedTasks.length ? (
          <ul className="task-list">
            {orderedTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                goalTitle={goal.title}
                onToggle={handleToggleTask}
                onEdit={handleEditTask}
              />
            ))}
          </ul>
        ) : null}

        {showAddForm ? (
          <form className={cx('task-add', adding && 'is-open')} onSubmit={submitTask}>
            <span className="task-add-mark" aria-hidden="true">
              <Icon name="plus" size={15} />
            </span>
            <input
              ref={inputRef}
              value={taskTitle}
              onChange={(event) => setTaskTitle(event.target.value)}
              onKeyDown={onInputKeyDown}
              onBlur={() => {
                if (!taskTitle.trim()) closeAdding()
              }}
              placeholder="下一步，先做点什么？"
              aria-label={`为「${goal.title}」添加一步`}
              maxLength={300}
              enterKeyHint="done"
            />
            {taskTitle.trim() && (
              <select className="task-schedule" aria-label="新任务日期" value={schedule}
                onChange={(event) => setSchedule(event.target.value)}>
                <option value="">无日期</option>
                <option value="0">今天</option>
                <option value="1">明天</option>
              </select>
            )}
            <button
              type="submit"
              className="task-add-submit"
              disabled={!taskTitle.trim()}
              aria-label="添加这一步"
            >
              <Icon name="arrowRight" size={16} />
            </button>
          </form>
        ) : null}

        {complete ? (
          <div className="goal-finished-note">
            <Icon name="checkCircle" size={15} />
            所有步子都已走完。想继续，就再添一步。
          </div>
        ) : null}
      </div>
    </article>
  )
})
