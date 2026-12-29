import { useRef, useState } from 'react'
import { useApp } from '../../lib/store'
import type { Goal } from '../../lib/types'
import { EditorSheet } from './EditorSheet'
import { GoalChecklist } from './GoalChecklist'
import type { ChecklistItem } from './taskUtils'

interface GoalEditorSheetProps {
  open: boolean
  goal: Goal | null
  onClose: () => void
  onSave: (title: string, why: string, items: ChecklistItem[]) => boolean
  onRequestDelete: (goal: Goal) => Promise<string | null>
}

export function GoalEditorSheet({ open, goal, onClose, onSave, onRequestDelete }: GoalEditorSheetProps) {
  const [why, setWhy] = useState(goal?.why ?? '')
  const [items, setItems] = useState<ChecklistItem[]>(goal?.tasks ?? [])
  const whyRef = useRef<HTMLTextAreaElement>(null)
  const { getData } = useApp()

  const save = (title: string) => {
    if (goal) {
      const saved = getData().goals.find(item => item.id === goal.id)
      if (!saved || saved.title !== goal.title || saved.why !== goal.why ||
          (saved.tasks !== goal.tasks && JSON.stringify(saved.tasks) !== JSON.stringify(goal.tasks))) {
        return '目标或清单已在另一页修改，请重新打开。'
      }
    }
    return onSave(title, why.trim(), items) ? null : '保存失败，请稍后再试。'
  }

  return (
    <EditorSheet
      open={open}
      kind="goal"
      initialTitle={goal?.title ?? ''}
      onClose={onClose}
      onDelete={goal ? () => onRequestDelete(goal) : undefined}
      onNext={() => whyRef.current?.focus()}
      onSave={save}
    >
      <textarea
        ref={whyRef}
        id="goal-why"
        className="goal-description"
        placeholder="说明"
        aria-label="说明"
        value={why}
        onChange={event => setWhy(event.target.value)}
        rows={1}
        maxLength={1000}
      />
      <GoalChecklist items={items} onChange={setItems} />
    </EditorSheet>
  )
}
