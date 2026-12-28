import type { ReactNode } from 'react'
import { useCalendarDay } from '../lib/calendarDay'
import { formatMonthDayWithWeekday, toDateKey } from '../lib/date'
import { Icon } from './Icon'

interface CollectionHeaderProps {
  title: string
  count: number
  children: ReactNode
}

export function CollectionHeader({ title, count, children }: CollectionHeaderProps) {
  const today = useCalendarDay()
  return (
    <header className="collection-header">
      <div className="collection-info">
        <h1>{title}</h1>
        <span className="collection-count tabular">{count}</span>
        <time className="collection-date" dateTime={toDateKey(today)}>
          <Icon name="calendar" size={16} />
          <span><span className="collection-year">{today.getFullYear()}年</span>{formatMonthDayWithWeekday(today)}</span>
        </time>
      </div>
      <div className="collection-actions">{children}</div>
    </header>
  )
}
