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
import { useApp } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import type { Idea } from '../../lib/types'
import { useTrashAction } from '../../lib/useTrashAction'
import { cx, newId } from '../../lib/utils'
import { AiPolishSheet } from './AiPolishSheet'
import { IdeaMarkdownEditor, type IdeaEditorHandle } from './IdeaMarkdownEditor'
import type { IdeaEditorHistory } from './sourceHistory'
import { rememberNewIdea } from './stream'

interface IdeaDetailViewProps {
  /** null while a new thought is being written: the page creates it on the first word. */
  ideaId: string | null
  onBack: () => void
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

/** Air kept between the caret's line and whatever covers the bottom edge. */
const CARET_AIR = 16

/**
 * One thought as a page of its own — the saved one, and the one being written.
 * A new thought starts with the draft last left behind, and exists from its
 * first word, so leaving the page never strands what was typed.
 */
export default function IdeaDetailView({ ideaId, onBack }: IdeaDetailViewProps) {
  const { data, dispatch, flushSave, getData, saveStatus } = useApp()
  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const composing = ideaId === null
  const [localId] = useState(() => ideaId ?? newId())
  const idea = data.ideas.find((item) => item.id === localId) ?? null
  const allTags = useMemo(() => collectTags(data.ideas), [data.ideas])
  const [initialDraft] = useState(() => (composing ? loadDraft() : null))
  const [text, setText] = useState(idea?.text ?? initialDraft?.text ?? '')
  const [tags, setTags] = useState<string[]>(idea?.tags ?? initialDraft?.tags ?? [])
  const [restored, setRestored] = useState(Boolean(initialDraft))
  const [aiOpen, setAiOpen] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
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
  // A page opened on a saved thought always has one; the composer gets its
  // idea the moment the first word is written.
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
    snapshot.current = idea
    if (latestText.current.trim() && idea.text !== latestText.current) {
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

  /**
   * The first word is what makes a thought exist. Until then there is nothing
   * to save but the draft, which is why an empty page leaves no trace.
   */
  const ensureIdea = (nextText: string): boolean => {
    if (created.current) return true
    if (!nextText.trim()) return false
    const now = Date.now()
    const nextIdea: Idea = {
      id: localId,
      text: nextText,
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

  const writeText = (next: string) => {
    setText(next)
    latestText.current = next
    setRestored(false)
    setAiUndo(null)
    scheduleCatchUp()
    if (next.trim()) {
      if (ensureIdea(next)) dispatch({ type: 'idea/update', id: localId, patch: { text: next, tags } })
      return
    }
    // Undoing the first edit should leave an empty composer without an auto-created card.
    if (!composing || !created.current) return
    const current = getData().ideas.find((item) => item.id === localId)
    if (!current || dispatch({ type: 'idea/undoAdd', idea: current })) created.current = false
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

  return (
    <div className="idea-page" ref={pageRef}>
      <article className="idea-page-content">
        <h1 className="sr-only">{composing ? '新念头' : '念头详情'}</h1>

        <div className="idea-page-meta">
          {idea ? (
            <time className="idea-detail-record" dateTime={new Date(idea.updatedAt).toISOString()}>
              {formatRecordTime(idea.updatedAt)}
            </time>
          ) : null}
          {idea?.pinned ? (
            <span className="idea-detail-pin" role="img" aria-label="已置顶">
              <Icon name="pin" size={12} filled />
              <span aria-hidden="true">已置顶</span>
            </span>
          ) : null}
          <div className="idea-mode-controls">
            <span className="idea-detail-count">{count} 字</span>
            <button
              type="button"
              className="idea-source-toggle"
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
          placeholder={composing ? '此刻在想什么？先写下来，不求完整。' : '把这一念写完整…'}
        />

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
            <span>已换成润色后的文字</span>
            <button type="button" onClick={() => restoreAiText(aiUndo)}>
              撤回
            </button>
          </div>
        ) : null}

        {!text.trim() ? (
          <p className={cx('field-hint', !composing && 'field-hint-warn')}>
            {!composing && <Icon name="alert" size={13} />}
            {composing ? '写下第一句，它就会自动收下。' : '至少写一句才会保存；或用下方删除这则念头。'}
          </p>
        ) : null}

        {/* Saving is silent: only a save that did not land earns a line here. */}
        {saveStatus === 'failed' || saveStatus === 'conflict' ? (
          <div className="idea-page-foot">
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

      <div className="idea-page-bar" ref={barRef}>
        <div className="idea-page-tools">
          <button
            type="button"
            className="detail-tool detail-tool-icon"
            aria-label="撤销"
            title="撤销"
            disabled={!history.canUndo}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editorRef.current?.runHistory('undo')}
          >
            <Icon name="undo" size={16} />
          </button>
          <button
            type="button"
            className="detail-tool detail-tool-icon"
            aria-label="重做"
            title="重做"
            disabled={!history.canRedo}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editorRef.current?.runHistory('redo')}
          >
            <Icon name="redo" size={16} />
          </button>
          <button
            type="button"
            className="detail-tool detail-tool-icon"
            aria-label="复制念头"
            title="复制念头"
            disabled={!count}
            onMouseDown={(event) => event.preventDefault()}
            onClick={copyText}
          >
            <Icon name="copy" size={16} />
          </button>
          {idea ? (
            <button
              type="button"
              className={cx('detail-tool', idea.pinned && 'is-active')}
              onClick={() => dispatch({ type: 'idea/togglePin', id: localId })}
              aria-pressed={idea.pinned}
              aria-label={idea.pinned ? '取消置顶' : '置顶这一念'}
              title={idea.pinned ? '取消置顶' : '置顶'}
            >
              <Icon name="pin" size={16} filled={idea.pinned} />
              <span>{idea.pinned ? '已置顶' : '置顶'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="detail-tool detail-tool-danger"
            onClick={remove}
            aria-label={idea ? '删除这一念' : '放弃这一念'}
            title={idea ? '删除这一念' : '放弃这一念'}
          >
            <Icon name="trash" size={16} />
            <span>{idea ? '删除' : '放弃'}</span>
          </button>
          <button
            type="button"
            className={cx('detail-tool detail-tool-tag', tags.length > 0 && 'is-active')}
            onClick={() => setTagOpen(true)}
            aria-label={tags.length ? `分类标签，已加 ${tags.length} 个` : '添加分类标签'}
            title="分类标签"
          >
            <Icon name="tag" size={16} />
            {tags.length > 0 ? (
              <i className="detail-tool-badge" aria-hidden="true">
                {tags.length}
              </i>
            ) : null}
          </button>
          {count ? (
            <button
              type="button"
              className="detail-tool detail-tool-ai"
              onClick={() => setAiOpen(true)}
              aria-label="AI 润色"
              title="AI 润色"
            >
              <Icon name="spark" size={16} />
            </button>
          ) : null}
        </div>
        <Button
          variant="primary"
          className="detail-done"
          icon="check"
          onClick={finish}
        >
          完成
        </Button>
      </div>

      <Sheet
        open={tagOpen}
        onClose={() => setTagOpen(false)}
        title="分类标签"
        subtitle="加了标签，以后才好翻回来。"
        titleId="idea-tag-title"
        initialFocusRef={tagInputRef}
        footer={
          <>
            <span className="ai-footer-hint">
              {tags.length ? `已加 ${tags.length} 个标签` : '还没有标签'}
            </span>
            <Button variant="primary" icon="check" onClick={() => setTagOpen(false)}>
              好了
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
        contextLabel={composing ? '润色正在写的这则念头' : '润色这则已经收下的念头'}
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
