import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { TagEditor } from '../../components/TagEditor'
import { useToast } from '../../components/Toast'
import { writeClipboard } from '../../lib/clipboard'
import { formatRecordTime } from '../../lib/date'
import { clearDraft, loadDraft, saveDraft } from '../../lib/draft'
import { useApp, useSaveState } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import type { DrawingStroke, Idea } from '../../lib/types'
import { useTrashAction } from '../../lib/useTrashAction'
import { cx, newId } from '../../lib/utils'
import { AiPolishSheet } from './AiPolishSheet'
import { DrawingEditor } from './drawing/DrawingEditor'
import { DrawingPreview } from './drawing/DrawingPreview'
import type { SaveDrawing } from './drawing/useDrawingSession'
import { IdeaToolbar } from './IdeaToolbar'
import { IdeaImages } from './IdeaImages'
import { IdeaMarkdownEditor, type IdeaEditorHandle } from './IdeaMarkdownEditor'
import type { IdeaEditorHistory } from './sourceHistory'
import { rememberNewIdea } from './stream'
import { useIdeaImageUpload } from './useIdeaImageUpload'

interface IdeaDetailViewProps {
  /** null for a new thought, including after its first auto-save. */
  ideaId: string | null
  onBack: () => void
  onChat: (ideaId: string) => void
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

/** Air kept between the caret's line and whatever covers the bottom edge. */
const CARET_AIR = 16

/**
 * One thought as a page of its own — the saved one, and the one being written.
 * A new thought starts with the draft last left behind, and exists from its
 * first word or photo, so leaving the page never strands what was typed.
 */
export default function IdeaDetailView({ ideaId, onBack, onChat }: IdeaDetailViewProps) {
  const { data, dispatch, flushSave, getData } = useApp()
  const { saveStatus } = useSaveState()
  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const composing = ideaId === null
  const [localId] = useState(() => ideaId ?? newId())
  const idea = useMemo(() => data.ideas.find(item => item.id === localId) ?? null, [data.ideas, localId])
  const images = idea?.images ?? []
  const drawing = idea?.drawing ?? []
  const hasDrawing = drawing.length > 0
  const [initialDraft] = useState(() => (composing ? loadDraft() : null))
  const [text, setText] = useState(idea?.text ?? initialDraft?.text ?? '')
  const [tags, setTags] = useState<string[]>(idea?.tags ?? initialDraft?.tags ?? [])
  const [restored, setRestored] = useState(Boolean(initialDraft))
  const [aiOpen, setAiOpen] = useState(false)
  const [drawingOpen, setDrawingOpen] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
  const allTags = useMemo(() => tagOpen ? collectTags(data.ideas) : [], [tagOpen, data.ideas])
  const [aiUndo, setAiUndo] = useState<string | null>(null)
  const [source, setSource] = useState(false)
  const [history, setHistory] = useState<IdeaEditorHistory>({ canUndo: false, canRedo: false })
  const editorRef = useRef<IdeaEditorHandle>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const tagInputRef = useRef<HTMLInputElement>(null)
  const latestText = useRef(text)
  const snapshot = useRef<Idea | null>(idea)
  const caretFrame = useRef<number | null>(null)
  const catchUpTimer = useRef<number | null>(null)
  const created = useRef(ideaId !== null)

  const updateHistory = useCallback((next: IdeaEditorHistory) => {
    setHistory((current) => current.canUndo === next.canUndo && current.canRedo === next.canRedo ? current : next)
  }, [])

  /**
   * The page grows as the thought does, so the browser scrolls just far enough
   * to keep the caret visible — and that landing spot is exactly where the
   * action bar, or the keyboard under it, covers the page. Once the caret's
   * line would fall underneath, pull the page up by the overlap, no further.
   * A tap that raises the keyboard lands the same way, without a keystroke.
   */
  const catchUpCaret = useCallback(() => {
    const bar = barRef.current
    if (!bar) return
    const view = window.visualViewport
    // The keyboard covers the bar rather than pushing it up, so take whichever
    // of the two stands higher, and skip everything when even the end of the
    // field sits above both.
    const covered = Math.min(bar.getBoundingClientRect().top, view ? view.offsetTop + view.height : window.innerHeight)
    const limit = covered - CARET_AIR
    const caretBottom = editorRef.current?.caretBottom()
    if (caretBottom == null) return
    const overlap = caretBottom - limit
    if (overlap <= 0) return
    // Instant: the page scrolls smoothly, and a smooth chase would trail the caret.
    window.scrollBy({ top: overlap, behavior: 'instant' })
  }, [])

  const scheduleCatchUp = useCallback(() => {
    if (caretFrame.current === null) {
      caretFrame.current = window.requestAnimationFrame(() => {
        caretFrame.current = null
        catchUpCaret()
      })
    }
    // The browser's own caret scroll can land after this frame — on the way up
    // with the keyboard, mostly — so look again once it has settled.
    if (catchUpTimer.current !== null) window.clearTimeout(catchUpTimer.current)
    catchUpTimer.current = window.setTimeout(() => {
      catchUpTimer.current = null
      catchUpCaret()
    }, 260)
  }, [catchUpCaret])

  /**
   * Where the caret can end up under the bar without a keystroke: a tap that
   * puts it there, and the keyboard resizing the page under it. A selection
   * change is the tap; only a real height change — not the small shifts iOS
   * reports while the page scrolls — is worth chasing.
   */
  useEffect(() => {
    const view = window.visualViewport
    let lastHeight = view?.height ?? 0
    let keyboardFrame = 0
    const page = pageRef.current
    const moveBar = () => {
      keyboardFrame = 0
      if (!page || !view) return
      const inset = view.scale === 1
        ? Math.round(Math.max(0, window.innerHeight - view.height - view.offsetTop))
        : 0
      page.style.setProperty('--editor-keyboard-inset', `${inset}px`)
      page.classList.toggle('has-keyboard', inset > 4)
    }
    const scheduleBar = () => {
      if (!keyboardFrame) keyboardFrame = window.requestAnimationFrame(moveBar)
    }
    const onResize = () => {
      scheduleBar()
      if (!view || Math.abs(view.height - lastHeight) < 40) return
      lastHeight = view.height
      scheduleCatchUp()
    }
    const onSelectionChange = () => scheduleCatchUp()
    document.addEventListener('selectionchange', onSelectionChange)
    view?.addEventListener('resize', onResize)
    view?.addEventListener('scroll', scheduleBar)
    moveBar()
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange)
      view?.removeEventListener('resize', onResize)
      view?.removeEventListener('scroll', scheduleBar)
      if (keyboardFrame) window.cancelAnimationFrame(keyboardFrame)
      if (catchUpTimer.current !== null) window.clearTimeout(catchUpTimer.current)
    }
  }, [scheduleCatchUp])

  useEffect(
    () => () => {
      if (caretFrame.current !== null) window.cancelAnimationFrame(caretFrame.current)
      if (catchUpTimer.current !== null) window.clearTimeout(catchUpTimer.current)
      // Leaving the page must never strand a keystroke in memory only.
      void flushSave()
    },
    [flushSave],
  )

  // The store publishes a fresh snapshot shortly after typing pauses, and any
  // other tab's edit lands the same way. Only adopt text that actually differs
  // from what is on screen, so a save can never pull the caret backwards.
  useEffect(() => {
    if (!idea || idea === snapshot.current) return
    const cleared = !latestText.current.trim() && snapshot.current?.text.trim()
    snapshot.current = idea
    if (!cleared && idea.text !== latestText.current) {
      latestText.current = idea.text
      setText(idea.text)
      setAiUndo(null)
    }
    if (!sameTags(idea.tags, tags)) setTags(idea.tags)
  }, [idea, tags])

  const persistDraft = (nextText: string, nextTags: string[]) => {
    if (nextText.trim() || nextTags.length) {
      saveDraft({ text: nextText, tags: nextTags, updatedAt: Date.now() })
    } else {
      clearDraft()
    }
  }

  const ensureIdea = (nextText: string, nextImages = images, drawing?: DrawingStroke[]): boolean => {
    if (created.current) return true
    if (!nextText.trim() && !nextImages.length && !drawing?.length) return false
    const now = Date.now()
    const nextIdea: Idea = {
      id: localId,
      text: nextText,
      ...(nextImages.length ? { images: nextImages } : {}),
      ...(drawing?.length ? { drawing } : {}),
      tags,
      pinned: false,
      pinnedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    if (!dispatch({ type: 'idea/add', idea: nextIdea })) {
      // Not written yet: keep the words in the draft instead of dropping them.
      persistDraft(nextText, tags)
      return false
    }
    created.current = true
    clearDraft()
    // The stream hands this card its arrival when the page closes.
    rememberNewIdea(localId)
    return true
  }

  const discardEmptyIdea = () => {
    if (!composing || !created.current) return
    const current = getData().ideas.find((item) => item.id === localId)
    if (!current || dispatch({ type: 'idea/undoAdd', idea: current })) created.current = false
  }

  const updateImages = (next: string[]) => {
    const value = latestText.current
    if (!value.trim() && !next.length && !hasDrawing) {
      if (!composing) {
        showToast('请先添加文字或其他图片。也可以在「更多念头操作」中删除这一念。')
        return
      }
      discardEmptyIdea()
      persistDraft(value, tags)
      return
    }
    const saved = created.current
      ? dispatch({ type: 'idea/update', id: localId, patch: { text: value, tags, images: next } })
      : ensureIdea(value, next)
    if (!saved) {
      showToast('图片还没有保存，请稍后重试。', { tone: 'error' })
      return
    }
    void flushSave()
  }
  const { addFiles, progress, transfer } = useIdeaImageUpload(images, updateImages)

  const saveDrawing: SaveDrawing = (drawing, previous) => {
    const current = getData().ideas.find(item => item.id === localId)
    const stored = current?.drawing ?? []
    if (stored !== previous && JSON.stringify(stored) !== JSON.stringify(previous)) return 'conflict'
    if (!drawing.length && !latestText.current.trim() && !current?.images?.length) {
      if (!composing) return 'empty'
      discardEmptyIdea()
      persistDraft(latestText.current, tags)
      return created.current ? 'failed' : 'saved'
    }
    if (!created.current) return ensureIdea(latestText.current, images, drawing) ? 'saved' : 'failed'
    if (stored.length === drawing.length && stored.every((stroke, i) => stroke === drawing[i])) return 'saved'
    return dispatch({ type: 'idea/update', id: localId, patch: { drawing, text: latestText.current } })
      ? 'saved' : 'failed'
  }

  const writeText = (next: string) => {
    setText(next)
    latestText.current = next
    setRestored(false)
    setAiUndo(null)
    scheduleCatchUp()
    if (next.trim() || images.length || hasDrawing) {
      if (created.current) dispatch({ type: 'idea/update', id: localId, patch: { text: next, tags } })
      else ensureIdea(next)
      return
    }
    // Undoing the first edit should leave an empty composer without an auto-created card.
    discardEmptyIdea()
  }

  const updateText = (next: string) => {
    writeText(next)
    // Once the thought exists there is nothing left to keep as a draft.
    if (!created.current) persistDraft(next, tags)
  }

  const updateTags = (next: string[]) => {
    setTags(next)
    if (!created.current) {
      persistDraft(latestText.current, next)
      return
    }
    dispatch({
      type: 'idea/update',
      id: localId,
      patch: { tags: next, ...(latestText.current.trim() ? { text: latestText.current } : {}) },
    })
  }

  const restoreAiText = (previous: string) => {
    writeText(previous)
    if (!created.current) persistDraft(previous, tags)
  }

  const finish = () => {
    if (progress) return
    void flushSave()
    onBack()
  }

  const copyText = async () => {
    if (await writeClipboard(latestText.current)) {
      showToast('已复制念头', { duration: 2000 })
    } else {
      showToast('复制没有成功，可以选中正文手动复制。', { tone: 'error' })
    }
  }

  const remove = async () => {
    // Nothing was written, so there is nothing to throw away but the draft.
    if (!created.current) {
      clearDraft()
      onBack()
      return
    }
    const error = await moveToTrash({ kind: 'idea', id: localId })
    if (error) {
      showToast(error, { tone: 'error' })
      return
    }
    onBack()
  }

  if (!composing && !idea) {
    return (
      <div className="idea-page">
        <EmptyState
          icon="notes"
          compact
          title="这一念不在了"
          body="它可能已经被删除，或者这个链接指向的念头已经不在本机。"
        >
          <Button variant="secondary" icon="arrowLeft" onClick={onBack}>
            回到念头
          </Button>
        </EmptyState>
      </div>
    )
  }

  const count = text.trim().length
  const status = (count || images.length || hasDrawing) && idea && idea.text === text && ['pending', 'idle'].includes(saveStatus)
    ? saveStatus === 'pending' ? '正在保存' : '已保存到本机'
    : null

  return (
    <div className="idea-page" ref={pageRef}>
      <article className="idea-page-content" {...transfer}>
        <h1 className="sr-only">{composing ? '新念头' : '念头详情'}</h1>

        <div className="idea-page-meta">
          {idea ? (
            <time className="idea-detail-record" dateTime={new Date(idea.updatedAt).toISOString()}>
              {formatRecordTime(idea.updatedAt)}
            </time>
          ) : <span className="idea-new-label"><Icon name="edit" size={16} />新念头</span>}
          {idea?.pinned ? (
            <span className="idea-detail-pin" role="img" aria-label="已置顶">
              <Icon name="pin" size={12} filled />
              <span aria-hidden="true">已置顶</span>
            </span>
          ) : null}
          {!progress && status && (
            <span className="idea-save-status" role="img" aria-label={status} title={status}>
              <Icon name={saveStatus === 'pending' ? 'clock' : 'checkCircle'} size={15} /><span>{status}</span>
            </span>
          )}
          <div className="idea-mode-controls">
            <span className="idea-detail-count tabular">{count} 字</span>
            <button
              type="button"
              className="idea-source-toggle"
              title={source ? '返回即时编辑' : '编辑 Markdown 源码'}
              aria-pressed={source}
              onClick={() => setSource((current) => !current)}
            >
              <Icon name="code" size={16} />
              源码
            </button>
          </div>
        </div>

        <IdeaMarkdownEditor
          ref={editorRef}
          text={text}
          composing={composing}
          source={source}
          onChange={updateText}
          onHistoryChange={updateHistory}
          onCaretChange={scheduleCatchUp}
          onFinish={finish}
          placeholder={composing ? '此刻在想什么？' : '继续写下去…'}
        />

        {hasDrawing && !drawingOpen && (
          <button type="button" className="drawing-edit" aria-haspopup="dialog" aria-label="编辑画作"
            onClick={() => setDrawingOpen(true)}>
            <DrawingPreview drawing={drawing} />
            <Icon name="draw" size={19} />
          </button>
        )}

        {(images.length > 0 || progress) && (
          <IdeaImages images={images} progress={progress}
            onRemove={index => updateImages(images.filter((_, i) => i !== index))} />
        )}

        {restored && text.trim() ? (
          <div className="composer-restore">
            <Icon name="clock" size={14} />
            <span>已找回上次没写完的草稿</span>
            <button type="button" onClick={() => setRestored(false)}>
              知道了
            </button>
          </div>
        ) : null}

        {aiUndo !== null ? (
          <div className="inline-undo">
            <Icon name="spark" size={14} />
            <span>已替换原文</span>
            <button type="button" onClick={() => restoreAiText(aiUndo)}>
              撤回
            </button>
          </div>
        ) : null}

        {!text.trim() && !images.length && !hasDrawing && !progress ? (
          <p className={cx('field-hint', !composing && 'field-hint-warn')}>
            {!composing && <Icon name="alert" size={13} />}
            {composing ? '支持 Markdown，可粘贴或拖入图片，自动保存到本机。' : '正文为空，原文仍保留。可在「更多念头操作」中删除。'}
          </p>
        ) : null}

        {saveStatus === 'failed' || saveStatus === 'conflict' ? (
          <div className="idea-page-foot" role="alert">
            <span className="idea-page-save is-warn">
              <Icon name="alert" size={13} />
              {saveStatus === 'failed' ? '还没写进本地库' : '另一页已保存新版'}
            </span>
            {saveStatus === 'failed' ? (
              <button type="button" className="idea-page-retry" onClick={() => void flushSave()}>
                重试
              </button>
            ) : null}
            {saveStatus === 'conflict' ? (
              <span className="idea-page-foot-note">这里的编辑还没有合并，先别关掉这一页。</span>
            ) : null}
          </div>
        ) : null}
      </article>

      <IdeaToolbar
        ref={barRef}
        history={history}
        hasText={count > 0}
        progress={progress}
        pinned={idea?.pinned}
        tags={tags}
        onHistory={(action) => editorRef.current?.runHistory(action)}
        onCopy={copyText}
        onDraw={() => setDrawingOpen(true)}
        onUpload={addFiles}
        onPin={() => dispatch({ type: 'idea/togglePin', id: localId })}
        onRemove={remove}
        onTag={() => setTagOpen(true)}
        onPolish={() => setAiOpen(true)}
        onFinish={finish}
      />

      {drawingOpen && (
        <DrawingEditor drawing={idea?.drawing} onSave={saveDrawing} onRemove={remove}
          onClose={() => { void flushSave(); setDrawingOpen(false) }} />
      )}

      <Sheet
        open={tagOpen}
        onClose={() => setTagOpen(false)}
        title="分类标签"
        panelClassName="sheet-small"
        titleId="idea-tag-title"
        initialFocusRef={tagInputRef}
        footer={
          <>
            <span className="sheet-counter tabular">
              {tags.length} / 12 个标签
            </span>
            <Button variant="primary" icon="check" onClick={() => setTagOpen(false)}>
              完成
            </Button>
          </>
        }
      >
        <TagEditor
          value={tags}
          onChange={updateTags}
          suggestions={allTags}
          placeholder="加一个标签，回车确认"
          inputRef={tagInputRef}
        />
      </Sheet>

      <AiPolishSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onAfterClose={() => {
          editorRef.current?.focus()
        }}
        sourceText={text}
        onChat={() => {
          if (!ensureIdea(text)) {
            showToast('念头还未保存，请稍后再试。', { tone: 'error' })
            return
          }
          void flushSave()
          onChat(localId)
        }}
        onApply={(next) => {
          const previous = text
          writeText(next)
          setAiUndo(previous)
          if (!created.current) persistDraft(next, tags)
        }}
      />
    </div>
  )
}
