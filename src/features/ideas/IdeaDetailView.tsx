import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Button } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { TagEditor } from '../../components/TagEditor'
import { useToast } from '../../components/Toast'
import { formatRecordTime } from '../../lib/date'
import { useApp } from '../../lib/store'
import { collectTags } from '../../lib/tags'
import type { Idea } from '../../lib/types'
import { useTrashAction } from '../../lib/useTrashAction'
import { cx } from '../../lib/utils'
import { AiPolishSheet } from './AiPolishSheet'

interface IdeaDetailViewProps {
  ideaId: string
  onBack: () => void
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

/**
 * A saved thought as a page of its own. Unlike the composer sheet, this page
 * has room for the whole text, the tags and the save state at once, and it
 * keeps a URL of its own so the back gesture and a cold link both work.
 */
export function IdeaDetailView({ ideaId, onBack }: IdeaDetailViewProps) {
  const { data, dispatch, flushSave, saveStatus } = useApp()
  const { showToast } = useToast()
  const moveToTrash = useTrashAction()
  const idea = data.ideas.find((item) => item.id === ideaId) ?? null
  const allTags = useMemo(() => collectTags(data.ideas), [data.ideas])
  const [text, setText] = useState(idea?.text ?? '')
  const [tags, setTags] = useState<string[]>(idea?.tags ?? [])
  const [aiOpen, setAiOpen] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
  const [aiUndo, setAiUndo] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const tagInputRef = useRef<HTMLInputElement>(null)
  const latestText = useRef(text)
  const snapshot = useRef<Idea | null>(idea)
  const resizeFrame = useRef<number | null>(null)

  const applyHeight = useCallback(() => {
    const element = textareaRef.current
    if (!element || CSS.supports('field-sizing', 'content')) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [])

  const queueResize = useCallback(() => {
    if (resizeFrame.current !== null || CSS.supports('field-sizing', 'content')) return
    resizeFrame.current = window.requestAnimationFrame(() => {
      resizeFrame.current = null
      applyHeight()
    })
  }, [applyHeight])

  useLayoutEffect(() => {
    applyHeight()
  }, [applyHeight])

  useEffect(
    () => () => {
      if (resizeFrame.current !== null) window.cancelAnimationFrame(resizeFrame.current)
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
      queueResize()
    }
    if (!sameTags(idea.tags, tags)) setTags(idea.tags)
  }, [idea, tags, queueResize])

  // A page reached by a mouse is opened for editing; a phone keeps its
  // keyboard down until the reader taps into the text.
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    textareaRef.current?.focus({ preventScroll: true })
  }, [])

  const updateText = (next: string) => {
    setText(next)
    latestText.current = next
    setAiUndo(null)
    queueResize()
    if (next.trim()) {
      dispatch({ type: 'idea/update', id: ideaId, patch: { text: next, tags } })
    }
  }

  const updateTags = (next: string[]) => {
    setTags(next)
    dispatch({
      type: 'idea/update',
      id: ideaId,
      patch: { tags: next, ...(latestText.current.trim() ? { text: latestText.current } : {}) },
    })
  }

  const restoreAiText = (previous: string) => {
    setText(previous)
    latestText.current = previous
    setAiUndo(null)
    queueResize()
    if (previous.trim()) {
      dispatch({ type: 'idea/update', id: ideaId, patch: { text: previous, tags } })
    }
  }

  const finish = () => {
    void flushSave()
    onBack()
  }

  const remove = async () => {
    const error = await moveToTrash({ kind: 'idea', id: ideaId })
    if (error) {
      showToast(error, { tone: 'error' })
      return
    }
    onBack()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      finish()
    }
  }

  if (!idea) {
    return (
      <div className="idea-page">
        <EmptyState
          mark="失"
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
    <div className="idea-page">
      <article className={cx('idea-page-paper', idea.pinned && 'is-pinned')}>
        <h1 className="sr-only">念头详情</h1>

        <div className="idea-page-meta">
          <span className="idea-detail-record">
            <span className="idea-detail-record-label">最后记录</span>
            <time dateTime={new Date(idea.updatedAt).toISOString()}>
              {formatRecordTime(idea.updatedAt)}
            </time>
          </span>
          {idea.pinned ? (
            <span className="idea-detail-pin">
              <Icon name="pin" size={12} filled />
              已置顶
            </span>
          ) : null}
          <span className="idea-detail-count">{count} 字</span>
        </div>

        <textarea
          ref={textareaRef}
          id="idea-page-text"
          className="idea-page-text"
          value={text}
          onChange={(event) => updateText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="把这一念写完整…"
          aria-label="念头正文"
          spellCheck={false}
        />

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
          <p className="field-hint field-hint-warn">
            <Icon name="alert" size={13} />
            至少写一句才会保存；或用下方删除这则念头。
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

      <div className="idea-page-bar">
        <div className="idea-page-tools">
          <button
            type="button"
            className={cx('detail-tool', idea.pinned && 'is-active')}
            onClick={() => dispatch({ type: 'idea/togglePin', id: ideaId })}
            aria-pressed={idea.pinned}
            aria-label={idea.pinned ? '取消置顶' : '置顶这一念'}
            title={idea.pinned ? '取消置顶' : '置顶'}
          >
            <Icon name="pin" size={16} filled={idea.pinned} />
            <span>{idea.pinned ? '已置顶' : '置顶'}</span>
          </button>
          <button
            type="button"
            className="detail-tool detail-tool-danger"
            onClick={remove}
            aria-label="删除这一念"
            title="删除这一念"
          >
            <Icon name="trash" size={16} />
            <span>删除</span>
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
          aria-label="完成"
          title="完成"
        />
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
          textareaRef.current?.focus({ preventScroll: true })
        }}
        sourceText={text}
        contextLabel="润色这则已经收下的念头"
        onApply={(next) => {
          const previous = text
          setText(next)
          latestText.current = next
          setAiUndo(previous)
          queueResize()
          dispatch({ type: 'idea/update', id: ideaId, patch: { text: next, tags } })
        }}
      />
    </div>
  )
}
