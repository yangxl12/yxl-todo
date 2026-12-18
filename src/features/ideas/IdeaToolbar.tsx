import { useId, useState, type Ref } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { isMac } from '../../lib/utils'
import type { HistoryAction, IdeaEditorHistory } from './sourceHistory'

interface IdeaToolbarProps {
  ref: Ref<HTMLDivElement>
  history: IdeaEditorHistory
  hasText: boolean
  pinned?: boolean
  tags: string[]
  onHistory: (action: HistoryAction) => void
  onCopy: () => void
  onPin: () => void
  onRemove: () => void
  onTag: () => void
  onPolish: () => void
  onFinish: () => void
}

const markdownExamples = [
  ['标题', '## 二级标题'], ['加粗', '**重要的事**'], ['列表', '- 一个想法'],
  ['任务', '- [ ] 明天去做'], ['引用', '> 一句话'], ['行内代码', '`code`'],
]

export function IdeaToolbar({
  ref, history, hasText, pinned, tags, onHistory, onCopy, onPin, onRemove, onTag, onPolish, onFinish,
}: IdeaToolbarProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const shortcut = isMac() ? '⌘' : 'Ctrl'
  return (
    <div className="idea-page-bar" ref={ref}>
      <div className="idea-page-tools" role="group" aria-label="写作工具">
        <IconButton label="撤销" icon="undo" title={`撤销 · ${shortcut} Z`} disabled={!history.canUndo}
          onMouseDown={event => event.preventDefault()} onClick={() => onHistory('undo')} />
        <IconButton label="重做" icon="redo" title={`重做 · ${shortcut} Shift Z`} disabled={!history.canRedo}
          onMouseDown={event => event.preventDefault()} onClick={() => onHistory('redo')} />
        <IconButton label="复制念头" icon="copy" disabled={!hasText}
          onMouseDown={event => event.preventDefault()} onClick={onCopy} />
        <button type="button" className="detail-tool detail-tags" onClick={onTag}
          aria-label={tags.length ? `分类标签 ${tags.length} 个` : '添加分类标签'}
          aria-haspopup="dialog" title={tags.length ? tags.join('、') : '分类标签'}>
          <Icon name="tag" size={19} />
          <span>标签</span>
          {tags.length > 0 && <i aria-hidden="true">{tags.length}</i>}
        </button>
        <button type="button" className="detail-tool detail-polish" onClick={onPolish} disabled={!hasText}
          aria-label="AI 润色" aria-haspopup="dialog" title="AI 润色">
          <Icon name="ai" size={19} /><span>AI 润色</span>
        </button>
        <IconButton label="更多念头操作" icon="more" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} />
      </div>
      <Button variant="primary" className="detail-done" icon="check" onClick={onFinish}
        title={`完成 · ${shortcut} Enter`} aria-keyshortcuts="Control+Enter Meta+Enter">完成</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="念头操作" titleId={id} panelClassName="sheet-small">
        <div className="idea-options">
          {pinned !== undefined && (
            <button type="button" onClick={() => { onPin(); setOpen(false) }}>
              <Icon name="pin" size={19} filled={pinned} />{pinned ? '取消置顶' : '置顶这一念'}
            </button>
          )}
          <details>
            <summary><Icon name="code" size={19} />Markdown 写作提示<Icon name="chevronDown" size={16} /></summary>
            <dl>{markdownExamples.map(([label, example]) => (
              <div key={label}><dt>{label}</dt><dd><code>{example}</code></dd></div>
            ))}</dl>
          </details>
          <button type="button" className="danger-link" onClick={() => { setOpen(false); onRemove() }}>
            <Icon name="trash" size={19} />{pinned === undefined ? '放弃这一念' : '删除这一念'}
          </button>
        </div>
      </Sheet>
    </div>
  )
}
