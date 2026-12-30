import { useId, useRef, useState } from 'react'
import { Sheet } from './Modal'
import { Icon } from './Icon'
import { cx, jumpTo } from '../lib/utils'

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
  heading: boolean
  onSelect: () => void
}) {
  const [query, setQuery] = useState('')
  const compact = !selection.options.some(option => option.hint)
  const keyword = query.trim().toLocaleLowerCase('zh-CN')
  const results = keyword ? selection.options.filter(
    option => option.label.toLocaleLowerCase('zh-CN').includes(keyword),
  ) : selection.options

  return (
    <div className="choice-group" role="group" aria-label={label}>
      {heading && <h3 className="choice-group-label">{label}</h3>}
      {compact && selection.options.length > 12 && (
        <label className="choice-search">
          <Icon name="search" size={18} />
          <input type="search" aria-label="查找筛选项" placeholder="查找筛选项" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
      )}
      <div className={cx('choice-list', compact && 'choice-tags')}>
        {results.length === 0 && <p className="field-hint" role="status">没有匹配项，试试其他关键词。</p>}
        {results.map(option => {
          const selected = option.value === selection.value
          return (
            <button key={option.value === null ? 'all' : `choice-${option.value}`}
              type="button" aria-pressed={selected} className={cx('choice-item', selected && 'is-selected')}
              onClick={() => {
                selection.onChange(option.value)
                onSelect()
              }}>
              <span className="choice-copy">
                <span className="choice-label">{option.label}</span>
                {option.hint && <span className="choice-hint">{option.hint}</span>}
              </span>
              {selected && <span className="choice-check"><Icon name="check" size={16} /></span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface PageFilterProps<T extends FilterValue, S extends string> {
  title: string
  showSelection?: boolean
  filter?: Selection<T> & { label?: string; extraGroup?: { label: string; options: Array<ChoiceOption<T>> } }
  sort?: Selection<S>
}

export function PageFilter<T extends FilterValue, S extends string>({
  title, filter, sort, showSelection = true,
}: PageFilterProps<T, S>) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const close = () => setOpen(false)
  const finishSelection = () => {
    close()
    jumpTo(0)
  }
  const active = filter && showSelection && filter.value !== filter.options[0]?.value
  const canFilter = filter && (filter.options.length > 1 || active || !sort)
  const extra = filter?.extraGroup
  const current = active
    ? (filter.options.find(option => option.value === filter.value) ?? extra?.options.find(option => option.value === filter.value))?.label
    : undefined

  return (
    <>
      <button ref={trigger} type="button" className={cx('collection-filter', active && 'is-active')}
        aria-label={active && current ? `${title}，${current}` : title} title={active ? current : title} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(true)}>
        <Icon name="filter" size={20} />
        <span>{active ? current : filter ? '筛选' : '排序'}</span>
      </button>
      {active && (
        <button type="button" className="filter-reset" aria-label="取消当前筛选" title="清除筛选"
          onClick={() => {
            filter.onChange(filter.options[0].value)
            trigger.current?.focus({ preventScroll: true })
            jumpTo(0)
          }}>
          <Icon name="close" size={16} />
        </button>
      )}
      <Sheet open={open} onClose={close} title={title} titleId={titleId} panelClassName="sheet-small">
        {canFilter && <ChoiceList selection={filter} label={filter.label ?? title} heading={Boolean(sort || extra)} onSelect={finishSelection} />}
        {extra && <ChoiceList selection={{ ...filter, options: extra.options }} label={extra.label} heading onSelect={finishSelection} />}
        {sort && <ChoiceList selection={sort} label="排序" heading={Boolean(canFilter)} onSelect={finishSelection} />}
      </Sheet>
    </>
  )
}
