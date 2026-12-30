import { memo, useCallback, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import type { Goal, Task } from '../../lib/types'
import { cx } from '../../lib/utils'
import { TaskRow } from './TaskRow'
import { goalStats } from './taskUtils'

interface GoalCardProps {
  goal: Goal
  showProgress: boolean
  onEdit: (goal: Goal) => void
  onToggleTask: (goalId: string, taskId: string) => void
  onEditTask: (goalId: string, task: Task) => void
  onAddTask: (goalId: string, title: string) => boolean
}

export const GoalCard = memo(function GoalCard({
  goal,
  showProgress,
  onEdit,
  onToggleTask,
  onEditTask,
  onAddTask,
}: GoalCardProps) {
  const [taskTitle, setTaskTitle] = useState('')
  const [adding, setAdding] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { total, done, complete, progress } = goalStats(goal)
  const hasProgress = showProgress && total > 0

  // A goal with no steps keeps the input open: the card is the place to start,
  // so it should not need a tap before there is somewhere to type.
  const showAddForm = adding || total === 0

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
    setTaskTitle('')
  }

  const openAdding = () => {
    // Mobile Safari needs the input mounted and focused within the tap.
    if (!showAddForm) flushSync(() => setAdding(true))
    inputRef.current?.focus({ preventScroll: true })
  }

  const submitTask = (event?: FormEvent) => {
    event?.preventDefault()
    const cleaned = taskTitle.trim()
    if (!cleaned) {
      inputRef.current?.focus({ preventScroll: true })
      return
    }
    if (!onAddTask(goal.id, cleaned)) return
    setTaskTitle('')
    setAdding(true)
    inputRef.current?.focus({ preventScroll: true })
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
      className={cx('goal-card', complete && 'is-complete')}
      style={{ containIntrinsicBlockSize: `auto ${78 + total * 44}px` }}
      id={`goal-${goal.id}`}
      tabIndex={-1}
    >
      <header className="goal-summary">
        <h2 className="goal-title">{goal.title}</h2>
        <IconButton label="编辑目标" icon="more" size={21} className="goal-edit-button" onClick={handleEdit} />
        {goal.why && <p className="goal-why">{goal.why}</p>}
      </header>
      {hasProgress && (
        <div className="goal-meter">
          <span className="goal-progress-count tabular">已完成 {done}/{total}</span>
          <span className="goal-bar" role="progressbar" aria-label={`${goal.title}完成进度`}
            aria-valuenow={done} aria-valuemax={total}>
            <span style={{ transform: `scaleX(${progress})` }} />
          </span>
        </div>
      )}

      <div className="goal-tasks">
        {goal.tasks.length ? (
          <ul className="task-list">
            {goal.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                goalId={goal.id}
                goalTitle={goal.title}
                onToggle={handleToggleTask}
                onEdit={handleEditTask}
              />
            ))}
          </ul>
        ) : null}

        {showAddForm ? (
          <form className={cx('task-add', adding && 'is-open')} onSubmit={submitTask}>
            <Icon name="plus" size={18} className="task-add-mark" />
            <input
              ref={inputRef}
              value={taskTitle}
              onChange={(event) => setTaskTitle(event.target.value)}
              onKeyDown={onInputKeyDown}
              onBlur={() => {
                if (!taskTitle.trim()) closeAdding()
              }}
              placeholder={total ? '添加下一步' : '写下第一步'}
              aria-label={`为「${goal.title}」添加一步`}
              maxLength={300}
              enterKeyHint="done"
            />
            <button
              type="submit"
              className="task-add-submit"
              disabled={!taskTitle.trim()}
              aria-label="添加这一步"
            >
              <Icon name="arrowRight" size={16} />
            </button>
          </form>
        ) : (
          <button type="button" aria-label={`为「${goal.title}」添加一步`}
            className="goal-add-button" onClick={openAdding}>
            <Icon name="plus" size={18} />添加一步
          </button>
        )}
      </div>
    </article>
  )
})
