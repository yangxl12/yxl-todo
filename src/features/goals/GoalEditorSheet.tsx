import { useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Modal'
import type { DomainKey, Goal } from '../../lib/types'
import { DOMAINS } from '../../lib/domains'
import { cx } from '../../lib/utils'
import { useApp } from '../../lib/store'
import { DateField } from './DateField'

interface GoalEditorSheetProps {
  open: boolean
  mode: 'create' | 'edit'
  goal: Goal | null
  initialDomain?: DomainKey
  onClose: () => void
  onSave: (values: { title: string; why: string; domain: DomainKey; dueDate: string | null }) => void
  onRequestDelete?: (goal: Goal) => Promise<string | null>
}

export function GoalEditorSheet({
  open,
  mode,
  goal,
  initialDomain = 'life',
  onClose,
  onSave,
  onRequestDelete,
}: GoalEditorSheetProps) {
  // The parent remounts this sheet for every open, so the saved goal (or a
  // blank draft) is already in state before the dialog takes focus.
  const [title, setTitle] = useState(mode === 'edit' && goal ? goal.title : '')
  const [why, setWhy] = useState(mode === 'edit' && goal ? goal.why : '')
  const [domain, setDomain] = useState<DomainKey>(mode === 'edit' && goal ? goal.domain : initialDomain)
  const [dueDate, setDueDate] = useState<string | null>(
    mode === 'edit' && goal ? goal.dueDate : null,
  )
  const [error, setError] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)
  const initial = useRef(goal)
  const { getData } = useApp()

  const handleSave = () => {
    const cleaned = title.trim()
    if (!cleaned) {
      setError('请输入目标名称。')
      titleRef.current?.focus()
      return
    }
    const original = initial.current
    if (mode === 'edit' && original) {
      const saved = getData().goals.find((item) => item.id === original.id)
      if (!saved || saved.title !== original.title || saved.why !== original.why ||
          saved.domain !== original.domain || saved.dueDate !== original.dueDate) {
        setError('这个目标已在另一页改动。可以复制当前输入，再打开最新版。')
        return
      }
    }
    onSave({ title: cleaned, why: why.trim(), domain, dueDate })
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={mode === 'create' ? '立下一个目标' : '整理这个目标'}
      titleId="goal-editor-title"
      panelClassName="goal-editor-sheet"
      initialFocusRef={titleRef}
      footer={
        <div className="sheet-foot-split">
          {mode === 'edit' && goal && onRequestDelete ? (
            <Button variant="ghost" className="delete-action" icon="trash" onClick={async () => setError(await onRequestDelete(goal) ?? '')}>
              删除目标
            </Button>
          ) : (
            <span />
          )}
          <div className="footer-button-group">
            <Button variant="ghost" className="goal-cancel" onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" icon={mode === 'create' ? 'target' : 'check'} onClick={handleSave}>
              {mode === 'create' ? '立下目标' : '保存修改'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="form-field">
        <label className="field-label" htmlFor="goal-title">
          想做成什么
        </label>
        <input
          ref={titleRef}
          id="goal-title"
          className={cx('text-field', error && 'has-error')}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value)
            if (error) setError('')
          }}
          placeholder="例如，做一本冬日摄影集"
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) handleSave()
          }}
          aria-invalid={Boolean(error)}
          maxLength={120}
        />
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>

      <div className="form-field">
        <span className="field-label">分类</span>
        <div role="group" className="domain-picker" aria-label="目标分类">
          {DOMAINS.map(item => (
            <button key={item.key} type="button" aria-pressed={item.key === domain}
              className={`domain-${item.key}`} onClick={() => setDomain(item.key)}>
              <span className="domain-dot" />{item.label}
            </button>
          ))}
        </div>
      </div>

      <DateField id="goal-due" label="截止日期" value={dueDate} onChange={setDueDate} />

      <div className="form-field">
        <label className="field-label" htmlFor="goal-why">
          为什么想做成它
          <span className="field-optional">可选</span>
        </label>
        <textarea
          id="goal-why"
          className="textarea-field"
          value={why}
          onChange={(event) => setWhy(event.target.value)}
          placeholder="写下一句想提醒自己的话"
          rows={2}
          maxLength={1000}
        />
      </div>

    </Sheet>
  )
}
