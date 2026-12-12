import type { ReactNode } from 'react'
import { useCalendarDay } from '../lib/calendarDay'
import { formatFullDate, toDateKey } from '../lib/date'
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
        <span className="collection-count">{count}</span>
        <time className="collection-date" dateTime={toDateKey(today)}>
          <Icon name="calendar" size={16} />
          {formatFullDate(today)}
        </time>
      </div>
      {children}
    </header>
  )
}
