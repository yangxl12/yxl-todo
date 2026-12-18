import { useCalendarDay } from '../../lib/calendarDay'
import { addDays, toDateKey } from '../../lib/date'
import { Icon } from '../../components/Icon'

interface DateFieldProps {
  id: string
  label: string
  value: string | null
  onChange: (date: string | null) => void
}

export function DateField({ id, label, value, onChange }: DateFieldProps) {
  const today = useCalendarDay()
  return (
    <div className="form-field">
      <label className="field-label" htmlFor={id}>{label}<span className="field-optional">可选</span></label>
      <div className="date-row">
        <input id={id} type="date" className="date-field" value={value ?? ''} max="9999-12-31"
          onChange={(event) => onChange(event.target.value || null)} />
        <div className="date-shortcuts">
          {['今天', '明天'].map((name, offset) => {
            const date = toDateKey(addDays(today, offset))
            return (
              <button key={name} type="button" className="mini-action" aria-pressed={value === date}
                onClick={() => onChange(date)}>{name}</button>
            )
          })}
          <button type="button" className="mini-action" aria-label="清除日期" title="清除日期"
            disabled={!value} onClick={() => onChange(null)}><Icon name="close" size={16} /></button>
        </div>
      </div>
    </div>
  )
}
