import { useId, useRef, useState, type Ref } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { IMAGE_TYPES, MAX_IDEA_IMAGES } from '../../lib/ideaImages'
import { isMac } from '../../lib/utils'
import type { HistoryAction, IdeaEditorHistory } from './sourceHistory'
import type { ImageProgress } from './useIdeaImageUpload'

interface IdeaToolbarProps {
  ref: Ref<HTMLDivElement>
  history: IdeaEditorHistory
  hasText: boolean
  progress: ImageProgress | null
  pinned?: boolean
  tags: string[]
  onHistory: (action: HistoryAction) => void
  onCopy: () => void
  onDraw: () => void
  onUpload: (files: File[]) => void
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
  ref, history, hasText, progress, pinned, tags, onHistory, onCopy, onDraw, onUpload, onPin, onRemove, onTag, onPolish, onFinish,
}: IdeaToolbarProps) {
  const [open, setOpen] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const id = useId()
  const shortcut = isMac() ? '⌘' : 'Ctrl'
  const processing = progress !== null
  return (
    <div className="idea-page-bar" ref={ref}>
      {progress && (
        <div className="idea-upload-progress" role="status" aria-atomic="true">
          正在处理图片
          <span className="tabular">{progress.current} / {progress.total}</span>
          <div aria-hidden="true">
            {Array.from({ length: progress.total }, (_, i) => (
              <i key={i} className={i + 1 === progress.current ? 'is-current' : i < progress.current ? 'is-done' : ''} />
            ))}
          </div>
        </div>
      )}
      <div className="idea-page-tools" role="group" aria-label="写作工具">
        <IconButton label="撤销" icon="undo" title={`撤销 · ${shortcut} Z`} disabled={!history.canUndo}
          onMouseDown={event => event.preventDefault()} onClick={() => onHistory('undo')} />
        <IconButton label="重做" icon="redo" title={`重做 · ${shortcut} Shift Z`} disabled={!history.canRedo}
          onMouseDown={event => event.preventDefault()} onClick={() => onHistory('redo')} />
        <IconButton label="画画" icon="draw" aria-haspopup="dialog" onClick={onDraw} />
        <input hidden ref={picker} type="file" multiple accept={IMAGE_TYPES.join(',') + ',.jpg,.jpeg,.png,.webp,.gif,.avif'}
          aria-label="选择念头图片"
          onChange={event => {
            onUpload(Array.from(event.target.files ?? []))
            event.target.value = ''
          }} />
        <button type="button" className="detail-tool detail-images" disabled={processing}
          aria-label={processing ? '正在处理图片' : '上传图片'} title={`上传图片，最多 ${MAX_IDEA_IMAGES} 张，大图自动压缩`}
          onClick={() => picker.current?.click()}>
          <Icon name={processing ? 'clock' : 'image'} size={19} /><span>图片</span>
        </button>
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
      <Button variant="primary" className="detail-done" icon="check" onClick={onFinish} disabled={processing}
        title={`完成 · ${shortcut} Enter`} aria-keyshortcuts="Control+Enter Meta+Enter">完成</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="念头操作" titleId={id} panelClassName="sheet-small">
        <div className="idea-options">
          <button type="button" disabled={!hasText} onClick={() => { onCopy(); setOpen(false) }}>
            <Icon name="copy" size={19} />复制念头
          </button>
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
