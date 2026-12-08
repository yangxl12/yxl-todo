import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from './Button'
import { Sheet } from './Modal'
import { Icon } from './Icon'
import { cx } from '../lib/utils'

interface ChoiceOption<T> {
  value: T
  label: string
  hint?: string
}

interface Selection<T> {
  options: Array<ChoiceOption<T>>
  value: T
  onChange: (value: T) => void
}

type FilterValue = string | null

function ChoiceList<T extends FilterValue>({ selection, label, heading, onSelect }: {
  selection: Selection<T>
  label: string
  heading?: boolean
  onSelect: () => void
}) {
  return (
    <div className="choice-group" role="group" aria-label={label}>
      {heading ? <h3 className="choice-group-label">{label}</h3> : null}
      <div className="choice-list">
        {selection.options.map((option) => (
          <button
            key={option.value === null ? 'all' : `choice-${option.value}`}
            type="button"
            aria-pressed={option.value === selection.value}
            className={cx('choice-item', option.value === selection.value && 'is-selected')}
            onClick={() => {
              selection.onChange(option.value)
              onSelect()
            }}
          >
            <span className="choice-copy">
              <span className="choice-label">{option.label}</span>
              {option.hint ? <span className="choice-hint">{option.hint}</span> : null}
            </span>
            <span className="choice-check" aria-hidden="true">
              {option.value === selection.value ? <Icon name="check" size={15} /> : null}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

interface PageFilterProps<T extends FilterValue, S extends string> {
  toolbar: HTMLElement | null
  title: string
  filter: Selection<T> & { label?: string }
  sort?: Selection<S>
}

export function PageFilter<T extends FilterValue, S extends string>({
  toolbar,
  title,
  filter,
  sort,
}: PageFilterProps<T, S>) {
  const [open, setOpen] = useState(false)
  const titleId = useId()
  const close = () => setOpen(false)
  const active = filter.value !== filter.options[0]?.value

  return (
    <>
      {toolbar && createPortal(
        <IconButton
          icon="filter"
          label={title}
          className={active ? 'is-active' : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        />,
        toolbar,
      )}
      <Sheet open={open} onClose={close} title={title} titleId={titleId} panelClassName="sheet-small">
        <ChoiceList selection={filter} label={filter.label ?? title} heading={Boolean(sort)} onSelect={close} />
        {sort ? <ChoiceList selection={sort} label="排序" heading onSelect={close} /> : null}
      </Sheet>
    </>
  )
}
