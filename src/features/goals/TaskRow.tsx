import { memo } from 'react'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useCalendarDay } from '../../lib/calendarDay'
import { formatDueDate, getDueTone } from '../../lib/date'
import { PRIORITY_LABEL } from '../../lib/domains'
import { taskElementId } from '../../lib/itemFocus'
import type { Task } from '../../lib/types'
import { cx } from '../../lib/utils'

interface TaskRowProps {
  task: Task
  goalId: string
  goalTitle: string
  onToggle: (task: Task) => void
  onEdit: (task: Task) => void
}

export const TaskRow = memo(function TaskRow({ task, goalId, goalTitle, onToggle, onEdit }: TaskRowProps) {
  const today = useCalendarDay()
  const tone = getDueTone(task.dueDate, task.done, today)

  return (
    <li className={cx('task-row', task.done && 'is-done')} tabIndex={-1} id={taskElementId(goalId, task.id)}>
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
              <time dateTime={task.dueDate} title={task.dueDate} className={cx('task-due', tone && `due-${tone}`)}>
                <Icon name="calendar" size={14} />
                {tone === 'overdue' && <span>已逾期</span>}
                <span>{formatDueDate(task.dueDate, today)}</span>
              </time>
            ) : null}
            {task.priority !== 'normal' ? (
              <span className={cx('task-priority', `priority-${task.priority}`)}>
                <Icon name="flag" size={13} />
                {PRIORITY_LABEL[task.priority]}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      <IconButton
        label={`编辑「${task.title}」`}
        icon="edit"
        size={16}
        subtle
        className="task-edit"
        onClick={() => onEdit(task)}
      />
    </li>
  )
})
