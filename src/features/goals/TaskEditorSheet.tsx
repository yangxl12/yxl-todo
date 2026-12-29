import { useState } from 'react'
import { PRIORITIES } from '../../lib/domains'
import { useApp } from '../../lib/store'
import type { Goal, Priority, Task } from '../../lib/types'
import { EditorSheet } from './EditorSheet'

interface TaskEditorSheetProps {
  open: boolean
  goal: Goal | null
  task: Task | null
  onClose: () => void
  onSave: (values: Pick<Task, 'title' | 'priority'>) => boolean
  onRequestDelete: (goal: Goal, task: Task) => Promise<string | null>
}

export function TaskEditorSheet({ open, goal, task, onClose, onSave, onRequestDelete }: TaskEditorSheetProps) {
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'normal')
  const { getData } = useApp()
  if (!goal || !task) return null

  const save = (title: string) => {
    const saved = getData().goals.find(item => item.id === goal.id)?.tasks.find(item => item.id === task.id)
    if (!saved || saved.title !== task.title || saved.priority !== task.priority) {
      return '任务已在另一页修改，请重新打开。'
    }
    if (title === task.title && priority === task.priority) {
      onClose()
      return null
    }
    return onSave({ title, priority }) ? null : '保存失败，请稍后再试。'
  }

  return (
    <EditorSheet
      open={open}
      kind="task"
      initialTitle={task.title}
      onClose={onClose}
      onDelete={() => onRequestDelete(goal, task)}
      onSave={save}
    >
      <div className="priority-picker" role="group" aria-label="优先级">
        {PRIORITIES.map(item => (
          <button key={item.value} type="button" aria-pressed={priority === item.value}
            className={`priority-option priority-${item.value}`} onClick={() => setPriority(item.value)}>
            <span className="priority-dot" />
            {item.label}
          </button>
        ))}
      </div>
    </EditorSheet>
  )
}
