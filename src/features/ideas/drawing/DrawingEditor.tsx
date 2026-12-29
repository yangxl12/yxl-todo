import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { IconButton } from '../../../components/Button'
import { ConfirmSheet } from '../../../components/ConfirmSheet'
import { Icon } from '../../../components/Icon'
import { Modal, Sheet } from '../../../components/Modal'
import type { DrawingStroke } from '../../../lib/types'
import { DrawingBoard, type BoardState, type Brush, type Tool } from './DrawingBoard'
import { defaultBrushes, DrawingTools } from './DrawingTools'
import { exportDrawing } from './exportDrawing'
import { bindPointerInput } from './pointerInput'
import { useDrawingSession, type SaveDrawing } from './useDrawingSession'

interface DrawingEditorProps {
  drawing?: DrawingStroke[]
  onSave: SaveDrawing
  onClose: () => void
  onRemove: () => void
}

export function DrawingEditor({ drawing, onSave, onClose, onRemove }: DrawingEditorProps) {
  const title = useId()
  const menuTitle = useId()
  const base = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const board = useRef<DrawingBoard>(null)
  const brushes = useRef({ ...defaultBrushes })
  const [brush, setBrush] = useState(defaultBrushes.pen)
  const active = useRef(brush)
  const [expanded, setExpanded] = useState(false)
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState<'empty' | 'discard' | null>(null)
  const [state, setState] = useState<BoardState>({ canUndo: false, canRedo: false, empty: true, selected: false })
  const { current, edit, flush, discard, error } = useDrawingSession(drawing, onSave)

  useLayoutEffect(() => {
    const canvas = overlay.current!
    const instance = new DrawingBoard(base.current!, canvas, current.current, setState, edit)
    board.current = instance
    const unbind = bindPointerInput(canvas, instance, () => {
      setExpanded(false)
      return active.current
    })
    return () => {
      unbind()
      instance.dispose()
      board.current = null
    }
  }, [])

  function finish() {
    board.current?.end()
    const result = flush()
    if (result === 'empty') setConfirm('empty')
    else if (result === 'saved') onClose()
  }

  function change(next: Brush) {
    if (next.tool !== 'eraser' && next.tool !== 'select') brushes.current[next.tool] = next
    active.current = next
    setBrush(next)
  }

  function pick(tool: Tool) {
    board.current?.deselect()
    setExpanded(tool !== 'select' && (brush.tool !== tool || !expanded))
    change(tool === 'select' || tool === 'eraser' ? { ...brush, tool } : brushes.current[tool])
  }

  function shortcut(event: KeyboardEvent) {
    const key = event.key.toLowerCase()
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' || key === 'y') board.current?.history(key === 'y' || event.shiftKey ? 'redo' : 'undo')
      else if (key === 'a') {
        pick('select')
        board.current?.selectAll()
      } else if (key === 'enter') finish()
      else return
    } else if ((key === 'delete' || key === 'backspace') && state.selected) {
      board.current?.removeSelection()
    } else return
    event.preventDefault()
  }

  function dismiss() {
    if (expanded) setExpanded(false)
    else if (state.selected) board.current?.deselect()
    else finish()
  }

  return (
    <Modal open onClose={dismiss} labelledBy={title} panelClassName="drawing-modal" closeOnBackdrop={false}>
      <div className="drawing-editor" onKeyDown={shortcut}>
        <h2 id={title} className="sr-only">画画</h2>
        <header className="drawing-head">
          <IconButton icon="arrowLeft" size={26} label="保存并返回" onClick={finish} />
          {state.selected && <IconButton icon="trash" size={22} label="删除选中笔画" onClick={() => board.current?.removeSelection()} />}
          <IconButton icon="undo" size={24} label="撤销" disabled={!state.canUndo} onClick={() => board.current?.history('undo')} />
          <IconButton icon="redo" size={24} label="重做" disabled={!state.canRedo} onClick={() => board.current?.history('redo')} />
          <IconButton icon="more" size={25} label="更多画画操作" aria-haspopup="dialog" onClick={() => setMenu(true)} />
        </header>
        <div className="drawing-surface">
          <canvas ref={base} aria-hidden="true" />
          <canvas ref={overlay} tabIndex={-1} aria-label="画布" data-tool={brush.tool}
            onContextMenu={event => event.preventDefault()} />
        </div>
        {error && <div className="drawing-error" role="alert">{error}
          <button type="button" onClick={() => setConfirm('discard')}>放弃更改</button>
        </div>}
        <DrawingTools brush={brush} expanded={expanded} empty={state.empty} onPick={pick}
          onChange={change} onCollapse={() => setExpanded(false)} onClear={() => {
            board.current?.clear()
            setExpanded(false)
          }} />
      </div>

      <Sheet open={menu} title="画画操作" titleId={menuTitle} onClose={() => setMenu(false)} panelClassName="sheet-small">
        <div className="idea-options">
          <button type="button" onClick={() => {
            setMenu(false)
            setExpanded(false)
            board.current?.fitAll()
          }}><Icon name="target" />适应画布</button>
          <button type="button" disabled={state.empty} onClick={() => {
            setMenu(false)
            pick('select')
            board.current?.selectAll()
          }}><Icon name="grip" />选择全部笔画</button>
          <button type="button" disabled={state.empty} onClick={() => {
            setMenu(false)
            exportDrawing(current.current)
          }}><Icon name="download" />导出图片</button>
          <button type="button" className="danger-link" disabled={state.empty} onClick={() => {
            setMenu(false)
            setExpanded(false)
            board.current?.clear()
          }}><Icon name="trash" />清空画布</button>
        </div>
        <p className="field-hint">双指移动或缩放画布。用鼠标时，滚轮缩放，按住空格拖动。</p>
      </Sheet>
      <ConfirmSheet open={!!confirm} onClose={() => setConfirm(null)}
        onConfirm={confirm === 'empty' ? onRemove : () => { discard(); onClose() }}
        title={confirm === 'empty' ? '删除这则念头？' : '放弃未保存的更改？'}
        description={confirm === 'empty' ? '这则念头只有画作。清空后，整则念头会移至最近删除。' : '退出后无法找回这次未保存的笔画。'}
        confirmLabel={confirm === 'empty' ? '移至最近删除' : '放弃更改'} cancelLabel="继续画" />
    </Modal>
  )
}
