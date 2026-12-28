import { useMemo, useState } from 'react'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useCalendarDay } from '../../lib/calendarDay'
import { parseDateKey, toDateKey } from '../../lib/date'
import type { Idea } from '../../lib/types'
import { cx } from '../../lib/utils'
import { calendarDays, ideaDate, monthLabel, shiftMonth } from './archive'

interface IdeaCalendarProps {
  ideas: Idea[]
  selected?: string
  onDate: (date: string) => void
}

export function IdeaCalendar({ ideas, selected, onDate }: IdeaCalendarProps) {
  const today = useCalendarDay()
  const [viewedMonth, setMonth] = useState<Date | null>(null)
  const month = viewedMonth ?? parseDateKey(selected ?? '') ?? today
  const counts = useMemo(() => {
    const days = new Map<string, number>()
    for (const idea of ideas) {
      const key = ideaDate(idea)
      days.set(key, (days.get(key) ?? 0) + 1)
    }
    return days
  }, [ideas])
  const todayKey = toDateKey(today)
  const currentMonth = toDateKey(month).slice(0, 7)

  return (
    <section className="browse-card idea-calendar">
      <div className="browse-heading">
        <h2 aria-live="polite"><Icon name="calendar" size={18} />{monthLabel(currentMonth)}</h2>
        <IconButton label="上个月" icon="chevronLeft" onClick={() => setMonth(shiftMonth(month, -1))} />
        <IconButton label="下个月" icon="chevronRight" onClick={() => setMonth(shiftMonth(month, 1))} />
      </div>
      <div className="calendar-week">
        {Array.from('一二三四五六日', day => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-days tabular">
        {calendarDays(month).map(day => {
          const key = toDateKey(day)
          const count = counts.get(key)
          const className = cx(day.getMonth() !== month.getMonth() && 'outside', key === todayKey && 'today')
          const number = <span>{day.getDate()}</span>
          return count ? (
            <button key={key} type="button" className={className} aria-pressed={key === selected}
              aria-label={key} title={`${key} · ${count} 则念头`} aria-current={key === todayKey ? 'date' : undefined}
              onClick={() => {
                setMonth(day)
                onDate(key)
              }}>
              {number}
            </button>
          ) : (
            <span key={key} className={className}>{number}</span>
          )
        })}
      </div>
    </section>
  )
}
