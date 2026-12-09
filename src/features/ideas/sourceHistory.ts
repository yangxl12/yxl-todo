export type HistoryAction = 'undo' | 'redo'

export interface IdeaEditorHistory {
  canUndo: boolean
  canRedo: boolean
}

interface SourceEdit {
  text: string
  start: number
  end: number
}

const HISTORY_LIMIT = 100
const GROUP_DELAY = 500
const groupedInputs = new Set(['insertText', 'deleteContentBackward', 'deleteContentForward', 'insertCompositionText'])

function readEdit(field: HTMLTextAreaElement): SourceEdit {
  return { text: field.value, start: field.selectionStart, end: field.selectionEnd }
}

export class SourceHistory {
  private past: SourceEdit[] = []
  private future: SourceEdit[] = []
  private before: SourceEdit | null = null
  private group: { type: string; end: number; time: number } | null = null

  constructor(public text: string) {}

  get availability(): IdeaEditorHistory {
    return { canUndo: this.past.length > 0, canRedo: this.future.length > 0 }
  }

  capture(field: HTMLTextAreaElement): void {
    this.before = readEdit(field)
  }

  endGroup(): void {
    this.group = null
  }

  record(field: HTMLTextAreaElement, type: string): void {
    const next = readEdit(field)
    const previous = this.before ?? { ...next, text: this.text }
    this.before = null
    if (this.text === next.text) return

    const time = performance.now()
    const group = this.group
    const continued = group && group.type === type && (
      type === 'insertCompositionText' ||
      (time - group.time < GROUP_DELAY && previous.start === previous.end && previous.end === group.end)
    )
    if (!continued) {
      this.past.push(previous)
      if (this.past.length > HISTORY_LIMIT) this.past.shift()
    }
    this.group = groupedInputs.has(type) ? { type, end: next.end, time } : null
    this.future.length = 0
    this.text = next.text
  }

  step(action: HistoryAction, field: HTMLTextAreaElement): SourceEdit | undefined {
    const [from, to] = action === 'undo' ? [this.past, this.future] : [this.future, this.past]
    const edit = from.pop()
    if (!edit) return
    to.push(readEdit(field))
    this.before = null
    this.endGroup()
    this.text = edit.text
    return edit
  }
}
