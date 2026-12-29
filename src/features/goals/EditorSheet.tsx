import { useRef, useState, type ReactNode } from 'react'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Modal'

interface EditorSheetProps {
  open: boolean
  kind: 'goal' | 'task'
  initialTitle: string
  onClose: () => void
  onDelete?: () => Promise<string | null>
  onSave: (title: string) => string | null
  onNext?: () => void
  children: ReactNode
}

export function EditorSheet({ open, kind, initialTitle, onClose, onDelete, onSave, onNext, children }: EditorSheetProps) {
  const [title, setTitle] = useState(initialTitle)
  const [error, setError] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)
  const isGoal = kind === 'goal'
  const label = isGoal ? '标题' : '任务'
  const save = () => {
    if (!title.trim()) {
      setError(`请输入${label}`)
      titleRef.current?.focus()
      return
    }
    setError(onSave(title.trim()) ?? '')
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isGoal ? (onDelete ? '编辑目标' : '新增目标') : '编辑任务'}
      titleId={`${kind}-editor-title`}
      panelClassName={`checklist-editor ${kind}-editor-sheet`}
      initialFocusRef={titleRef}
      headContent={
        <input
          ref={titleRef}
          id={`${kind}-title`}
          className="editor-title"
          placeholder={label}
          aria-label={label}
          aria-invalid={Boolean(error && !title.trim())}
          maxLength={isGoal ? 120 : 300}
          value={title}
          onChange={event => {
            setTitle(event.target.value)
            setError('')
          }}
          enterKeyHint={onNext ? 'next' : 'done'}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) return
            event.preventDefault()
            if (onNext) onNext()
            else save()
          }}
        />
      }
      footer={
        <>
          {error && <p className="field-error" role="alert">{error}</p>}
          {onDelete && (
            <Button variant="ghost" size="small" className="delete-action" icon="trash"
              aria-label={isGoal ? '删除目标' : '删除任务'} onClick={async () => setError(await onDelete() ?? '')}>
              删除
            </Button>
          )}
          <Button variant="primary" size="small" onClick={save}>保存</Button>
        </>
      }
    >
      {children}
    </Sheet>
  )
}
