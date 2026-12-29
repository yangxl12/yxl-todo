import { useRef, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { newId } from '../../lib/utils'
import type { ChecklistItem } from './taskUtils'
import { useChecklistDrag } from './useChecklistDrag'

interface GoalChecklistProps {
  items: ChecklistItem[]
  onChange: (items: ChecklistItem[]) => void
}

export function GoalChecklist({ items, onChange }: GoalChecklistProps) {
  const list = useRef<HTMLUListElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)

  const focusItem = (index: number) => {
    const input = list.current?.children[index]?.querySelector('textarea')
    if (!input) return addButton.current?.focus()
    input.focus({ preventScroll: true })
    input.setSelectionRange(input.value.length, input.value.length)
    input.scrollIntoView({ block: 'nearest' })
  }

  const insert = (index: number) => {
    if (index > 0 && !items[index - 1].title.trim()) return focusItem(index - 1)
    const next = items.slice()
    next.splice(index, 0, { id: newId(), title: '', done: false })
    // Focus inside the tap so mobile keyboards stay open between rows.
    flushSync(() => onChange(next))
    focusItem(index)
  }

  const update = (index: number, patch: Partial<Pick<ChecklistItem, 'title' | 'done'>>) => {
    const next = items.slice()
    next[index] = { ...items[index], ...patch }
    onChange(next)
  }

  const remove = (index: number) => {
    flushSync(() => onChange(items.filter((_, i) => i !== index)))
    focusItem(Math.max(0, index - 1))
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return
    const next = items.slice()
    const [moving] = next.splice(from, 1)
    next.splice(to, 0, moving)
    onChange(next)
  }
  const drag = useChecklistDrag(move)

  const onKeyDown = (event: KeyboardEvent<HTMLLIElement>, index: number) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    const key = event.key
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault()
      const target = event.target
      flushSync(() => move(index, index + (key === 'ArrowUp' ? -1 : 1)))
      if (target instanceof HTMLElement) {
        target.focus({ preventScroll: true })
        target.scrollIntoView({ block: 'nearest' })
      }
    } else if (event.target instanceof HTMLTextAreaElement) {
      if (key === 'Enter') {
        event.preventDefault()
        insert(index + 1)
      } else if (key === 'Backspace' && !items[index].title) {
        event.preventDefault()
        remove(index)
      }
    }
  }

  return (
    <>
      <ul className="goal-checklist" aria-label="任务清单" ref={list}>
        {items.map((item, index) => (
          <li key={item.id} className="checklist-row" onKeyDown={event => onKeyDown(event, index)}>
            <button type="button" className="checklist-grip" aria-label={`调整第 ${index + 1} 项顺序`}
              title="拖动排序，或按 Alt + ↑/↓" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              disabled={items.length < 2}
              onPointerDown={event => drag.start(event, index)}
              onPointerMove={drag.track} onPointerUp={drag.finish}
              onPointerCancel={drag.finish} onLostPointerCapture={drag.finish}>
              <Icon name="grip" size={20} />
            </button>
            <button type="button" role="checkbox" aria-checked={item.done}
              className="task-check" aria-label={item.title || `清单项 ${index + 1}`}
              onClick={() => update(index, { done: !item.done })}>
              <Icon name="check" size={14} />
            </button>
            <textarea
              rows={1}
              className="checklist-text"
              aria-label={`清单项 ${index + 1}`}
              placeholder="清单项"
              value={item.title}
              onChange={event => update(index, { title: event.target.value })}
              maxLength={300}
              enterKeyHint="next"
            />
            {/* WebKit blurs the row before click, which would hide its remove button. */}
            <IconButton label={`删除第 ${index + 1} 项`} icon="close" className="checklist-remove"
              onMouseDown={event => event.preventDefault()}
              onClick={() => remove(index)} />
          </li>
        ))}
      </ul>
      <button ref={addButton} type="button" className="checklist-add" aria-label="添加清单项"
        onClick={() => insert(items.length)}>
        <Icon name="plus" size={22} />清单项
      </button>
    </>
  )
}
