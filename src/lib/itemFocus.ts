export function taskElementId(goalId: string, taskId: string) {
  return `task-${encodeURIComponent(goalId)}/${encodeURIComponent(taskId)}`
}

export function focusItem(id: string, fallbackId?: string) {
  const node = document.getElementById(id) ?? (fallbackId ? document.getElementById(fallbackId) : null)
  if (!node) return
  node.focus({ preventScroll: true })
  node.scrollIntoView({ behavior: 'instant', block: 'center' })
}
