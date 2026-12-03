import { useMemo, useState } from 'react'
import { Icon } from '../../components/Icon'
import { useCalendarDay } from '../../lib/calendarDay'
import { formatDueDate, getDueTone } from '../../lib/date'
import type { Goal, Task } from '../../lib/types'
import { cx } from '../../lib/utils'
import { getAgendaEntries } from './taskUtils'

interface AgendaProps {
  goals: Goal[]
  onToggle: (goalId: string, taskId: string) => void
  onEdit: (goalId: string, task: Task) => void
}

const PAGE_SIZE = 4

export function Agenda({ goals, onToggle, onEdit }: AgendaProps) {
  const today = useCalendarDay()
  const [upcoming, setUpcoming] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const entries = useMemo(() => getAgendaEntries(goals, today, upcoming), [goals, today, upcoming])
  const shown = entries.slice(0, limit)
  return (
    <section className="today-strip" aria-labelledby="today-strip-title">
      <div className="today-head">
        <div className="today-title-wrap">
          <span className="today-sun"><Icon name="calendar" size={21} /></span>
          <h2 id="today-strip-title">任务日程</h2>
        </div>
        <div className="agenda-range" role="group" aria-label="日程范围">
          {['今日待办', '未来 7 天'].map((label, index) => (
            <button type="button" key={label} aria-pressed={upcoming === (index === 1)}
              onClick={() => { setUpcoming(index === 1); setLimit(PAGE_SIZE) }}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="today-list">
        {shown.map(({ goal, task }) => {
          const tone = getDueTone(task.dueDate, task.done, today)
          return (
            <li key={`${goal.id}-${task.id}`} className="today-task">
              <button
                type="button"
                role="checkbox"
                aria-checked={false}
                aria-label={`完成「${task.title}」`}
                className="task-check"
                onClick={() => onToggle(goal.id, task.id)}
              >
                <Icon name="check" size={14} />
              </button>
              <div className="today-task-main">
                <button
                  type="button"
                  className="today-task-title"
                  onClick={() => onEdit(goal.id, task)}
                >
                  {task.title}
                </button>
                <span className="today-task-meta">
                  <span className={cx('today-task-goal', `domain-${goal.domain}`)}>
                    <span className="domain-dot" />
                    {goal.title}
                  </span>
                  <time className="agenda-date" dateTime={task.dueDate ?? undefined}>
                    {formatDueDate(task.dueDate, today)}
                  </time>
                  {tone === 'overdue' ? (
                    <span className="today-overdue">逾期</span>
                  ) : null}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      {!entries.length && <p className="agenda-empty" role="status">
        {upcoming ? '明天起的七天内没有待办。' : '今天没有到期或逾期的任务。'}
      </p>}
      {entries.length > limit && <button type="button" className="today-more"
        onClick={() => setLimit(limit + PAGE_SIZE)}>
        再看 {Math.min(PAGE_SIZE, entries.length - limit)} 件 · 共 {entries.length} 件
      </button>}
    </section>
  )
}
