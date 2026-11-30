import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { TagEditor } from '../../components/TagEditor'
import { useToast } from '../../components/Toast'
import { clearDraft, loadDraft, saveDraft } from '../../lib/draft'
import { useApp } from '../../lib/store'
import type { Idea } from '../../lib/types'
import { cx, isMac, newId } from '../../lib/utils'
import { AiPolishSheet } from './AiPolishSheet'

interface IdeaSheetProps {
  open: boolean
  allTags: string[]
  onClose: () => void
  onCreated: (id: string) => void
  onReopen: () => void
}

/**
 * The composer for a thought that does not exist yet. A saved thought is not
 * edited in a sheet — it opens as a page of its own (IdeaDetailView).
 */
export function IdeaSheet({ open, allTags, onClose, onCreated, onReopen }: IdeaSheetProps) {
  const { dispatch, flushSave } = useApp()
  const { showToast } = useToast()
  const [initialDraft] = useState(loadDraft)
  const [text, setText] = useState(initialDraft?.text ?? '')
  const [tags, setTags] = useState<string[]>(initialDraft?.tags ?? [])
  const [showTags, setShowTags] = useState(Boolean(initialDraft?.tags.length))
  const [restored, setRestored] = useState(Boolean(initialDraft))
  const [aiOpen, setAiOpen] = useState(false)
  const [aiUndo, setAiUndo] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const resizeFrame = useRef<number | null>(null)
  const submitting = useRef(false)

  const applyHeight = useCallback(() => {
    const element = textareaRef.current
    if (!element || CSS.supports('field-sizing', 'content')) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, window.innerHeight * 0.52)}px`
  }, [])

  // Keystrokes only schedule one measurement per frame instead of forcing a
  // synchronous layout inside every input event.
  const queueResize = useCallback(() => {
    if (resizeFrame.current !== null || CSS.supports('field-sizing', 'content')) return
    resizeFrame.current = window.requestAnimationFrame(() => {
      resizeFrame.current = null
      applyHeight()
    })
  }, [applyHeight])

  // Measure once before the sheet is painted: a long thought must not make
  // the panel grow a frame into its own entrance animation.
  useLayoutEffect(() => {
    if (open) applyHeight()
  }, [open, applyHeight])

  const persistDraft = (nextText: string, nextTags: string[]) => {
    if (nextText.trim() || nextTags.length) {
      saveDraft({ text: nextText, tags: nextTags, updatedAt: Date.now() })
    } else {
      clearDraft()
    }
  }

  useEffect(() => {
    if (!open) {
      setAiOpen(false)
      return
    }
    setAiUndo(null)
    queueResize()
  }, [open, queueResize])

  useEffect(
    () => () => {
      if (resizeFrame.current !== null) window.cancelAnimationFrame(resizeFrame.current)
    },
    [],
  )

  const reset = () => {
    setText('')
    setTags([])
    setShowTags(false)
    setRestored(false)
    setAiUndo(null)
    clearDraft()
    queueResize()
  }

  const submit = async () => {
    if (submitting.current) return
    const cleaned = text.trim()
    if (!cleaned) {
      textareaRef.current?.focus()
      return
    }

    const now = Date.now()
    const nextIdea: Idea = {
      id: newId(),
      text: cleaned,
      tags,
      pinned: false,
      pinnedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    submitting.current = true
    if (!dispatch({ type: 'idea/add', idea: nextIdea })) {
      submitting.current = false
      return
    }
    reset()
    onCreated(nextIdea.id)
    const saved = await flushSave()
    submitting.current = false
    if (!saved) return
    showToast('已收进念头', {
      actionLabel: '撤回',
      onAction: () => {
        if (!dispatch({ type: 'idea/undoAdd', idea: nextIdea })) return
        setText(cleaned)
        setTags(tags)
        setShowTags(Boolean(tags.length))
        setRestored(false)
        saveDraft({ text: cleaned, tags, updatedAt: Date.now() })
        onReopen()
      },
    })
  }

  const updateText = (next: string) => {
    setText(next)
    setRestored(false)
    setAiUndo(null)
    queueResize()
    persistDraft(next, tags)
  }

  const updateTags = (next: string[]) => {
    setTags(next)
    persistDraft(text, next)
  }

  const restoreAiText = (previous: string) => {
    setText(previous)
    setAiUndo(null)
    queueResize()
    persistDraft(previous, tags)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      void submit()
    }
  }

  const canSubmit = Boolean(text.trim())

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title="此刻的念头"
        subtitle="只在此设备，草稿会自动留住。"
        titleId="idea-sheet-title"
        panelClassName="idea-sheet idea-composer-sheet"
        bodyClassName="idea-composer-body"
        initialFocusRef={textareaRef}
        footer={
          <div className="composer-foot">
            <div className="composer-foot-tools">
              <button
                type="button"
                className={cx('tool-button', showTags && 'is-active')}
                onClick={() => setShowTags((value) => !value)}
                aria-expanded={showTags}
              >
                <Icon name="tag" size={16} />
                <span>{tags.length ? `${tags.length} 个标签` : '标签'}</span>
              </button>
              {canSubmit ? (
                <button
                  type="button"
                  className="tool-button tool-ai"
                  onClick={() => setAiOpen(true)}
                >
                  <Icon name="spark" size={16} />
                  <span>AI 润色</span>
                </button>
              ) : null}
            </div>
            <div className="composer-foot-submit">
              <span className="keyboard-hint" aria-hidden="true">
                {isMac() ? '⌘ ↵' : 'Ctrl ↵'}
              </span>
              <Button
                variant="primary"
                iconAfter="arrowRight"
                onClick={submit}
                disabled={!canSubmit}
              >
                收下
              </Button>
            </div>
          </div>
        }
      >
        <textarea
          ref={textareaRef}
          id="idea-sheet-text"
          className="idea-sheet-text"
          value={text}
          onChange={(event) => updateText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="此刻在想什么？先写下来，不求完整。"
          aria-label="写下一个念头"
          rows={5}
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

        {showTags ? (
          <div className="composer-tags">
            <TagEditor
              value={tags}
              onChange={updateTags}
              suggestions={allTags}
              placeholder="加标签，回车确认"
            />
          </div>
        ) : null}
      </Sheet>

      <AiPolishSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onAfterClose={() => {
          if (open) textareaRef.current?.focus({ preventScroll: true })
        }}
        sourceText={text}
        contextLabel="润色正在写的这则念头"
        onApply={(next) => {
          const previous = text
          setText(next)
          setAiUndo(previous)
          setRestored(false)
          queueResize()
          persistDraft(next, tags)
        }}
      />
    </>
  )
}
