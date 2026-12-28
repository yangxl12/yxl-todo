import { editorViewCtx } from '@milkdown/kit/core'
import { redo, redoDepth, undo, undoDepth } from '@milkdown/kit/prose/history'
import { Selection } from '@milkdown/kit/prose/state'
import { setMarkdown } from '@milkdown/kit/utils'
import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useToast } from '../../components/Toast'
import { caretLineBottom } from '../../lib/caretLine'
import { createIdeaEditor } from './ideaEditor'
import { normalizeIdeaMarkdown } from './normalizeIdeaMarkdown'
import { SourceHistory, type HistoryAction, type IdeaEditorHistory } from './sourceHistory'

export interface IdeaEditorHandle {
  focus(): void
  caretBottom(): number | null
  runHistory(action: HistoryAction): void
}

interface IdeaMarkdownEditorProps {
  ref: Ref<IdeaEditorHandle>
  text: string
  placeholder: string
  composing: boolean
  source: boolean
  onChange: (text: string) => void
  onHistoryChange: (history: IdeaEditorHistory) => void
  onCaretChange: () => void
  onFinish: () => void
}

export function IdeaMarkdownEditor({
  ref, text, placeholder, composing, source, onChange, onHistoryChange, onCaretChange, onFinish,
}: IdeaMarkdownEditorProps) {
  const { showToast } = useToast()
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const editor = useRef<ReturnType<typeof createIdeaEditor> | null>(null)
  const sourceHistory = useRef<SourceHistory | null>(null)
  const shownText = useRef(text)
  const [failed, setFailed] = useState(false)
  const inSource = source || failed
  const handlers = useRef({ text, inSource, onChange, onHistoryChange })

  useLayoutEffect(() => {
    handlers.current = { text, inSource, onChange, onHistoryChange }
    if (inSource && sourceHistory.current?.text !== text) {
      sourceHistory.current = new SourceHistory(text)
      onHistoryChange(sourceHistory.current.availability)
    }
    if (inSource || editor.current === null || shownText.current === text) return
    shownText.current = text
    editor.current.editor.action(setMarkdown(normalizeIdeaMarkdown(text), { addToHistory: false }))
  }, [text, inSource, onChange, onHistoryChange])

  useLayoutEffect(() => {
    if (inSource) return
    sourceHistory.current = null
    if (!editor.current) {
      onHistoryChange({ canUndo: false, canRedo: false })
      return
    }
    editor.current.editor.action((ctx) => {
      const { state } = ctx.get(editorViewCtx)
      onHistoryChange({ canUndo: undoDepth(state) > 0, canRedo: redoDepth(state) > 0 })
    })
  }, [inSource, onHistoryChange])

  useLayoutEffect(() => {
    const element = host.current!
    const mount = document.createElement('div')
    element.appendChild(mount)
    const startText = handlers.current.text
    const instance = createIdeaEditor(mount, normalizeIdeaMarkdown(startText), placeholder,
      message => showToast(message, { tone: 'error' }))
    let mounted = true
    instance.on((listener) => {
      listener.stateUpdated((_ctx, state, previous) => {
        if (!mounted || handlers.current.inSource) return
        const canUndo = undoDepth(state) > 0
        const canRedo = redoDepth(state) > 0
        if (canUndo !== (undoDepth(previous) > 0) || canRedo !== (redoDepth(previous) > 0)) {
          handlers.current.onHistoryChange({ canUndo, canRedo })
        }
      })
      listener.markdownUpdated((_ctx, markdown) => {
        if (!mounted || handlers.current.inSource) return
        // Remark adds a closing newline when it writes a block. Keep notes
        // that were written without a closing newline in that form.
        const next = shownText.current.endsWith('\n') ? markdown : markdown.replace(/\n$/, '')
        if (shownText.current === next) return
        shownText.current = next
        handlers.current.onChange(next)
      })
    })

    void instance.create().then(() => {
      if (!mounted) {
        void instance.destroy()
        return
      }
      editor.current = instance
      const current = handlers.current
      shownText.current = current.text
      if (current.text !== startText) {
        instance.editor.action(setMarkdown(normalizeIdeaMarkdown(current.text), { addToHistory: false }))
      }
      if (current.inSource || (!composing && !window.matchMedia('(hover: hover) and (pointer: fine)').matches)) return
      instance.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        if (composing) view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)))
        view.focus()
      })
    }).catch((error: unknown) => {
      if (!mounted) return
      console.error('念头 Markdown 编辑器未能启动', error)
      setFailed(true)
    })

    return () => {
      mounted = false
      mount.remove()
      if (editor.current === instance) {
        editor.current = null
        void instance.destroy()
      }
    }
  }, [composing, placeholder, showToast])

  useLayoutEffect(() => {
    const element = field.current
    if (!inSource || !element || CSS.supports('field-sizing', 'content')) return
    const resize = () => {
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [inSource, text])

  const runSourceHistory = useCallback((action: HistoryAction) => {
    const element = field.current
    const history = sourceHistory.current
    if (!element || !history) return
    const edit = history.step(action, element)
    if (!edit) return
    element.focus({ preventScroll: true })
    element.value = edit.text
    element.setSelectionRange(edit.start, edit.end)
    handlers.current.onChange(edit.text)
    handlers.current.onHistoryChange(history.availability)
  }, [])

  useLayoutEffect(() => {
    const element = field.current
    if (!inSource || !element) return
    const beforeInput = (event: InputEvent) => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault()
        runSourceHistory(event.inputType === 'historyUndo' ? 'undo' : 'redo')
      } else {
        sourceHistory.current?.capture(element)
      }
    }
    element.addEventListener('beforeinput', beforeInput)
    return () => element.removeEventListener('beforeinput', beforeInput)
  }, [inSource, runSourceHistory])

  useImperativeHandle(ref, () => ({
    focus() {
      if (inSource) field.current?.focus({ preventScroll: true })
      else editor.current?.editor.action((ctx) => ctx.get(editorViewCtx).focus())
    },
    runHistory(action) {
      if (inSource) {
        runSourceHistory(action)
        return
      }
      editor.current?.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        if (view.composing) return
        const command = action === 'undo' ? undo : redo
        if (command(view.state, view.dispatch)) view.focus()
      })
    },
    caretBottom() {
      const fieldElement = field.current
      if (inSource && fieldElement) {
        return document.activeElement === fieldElement ? caretLineBottom(fieldElement) : null
      }
      const selection = document.getSelection()
        // The native selection reports the caret inside embedded code editors.
      const anchor = selection?.focusNode
      if (!anchor || !host.current?.contains(anchor) ||
          !host.current.contains(document.activeElement)) return null
      return editor.current?.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        if (view.hasFocus()) return view.coordsAtPos(view.state.selection.head).bottom
        const caret = document.createRange()
        caret.setStart(anchor, selection.focusOffset)
        caret.collapse(true)
        return caret.getClientRects()[0]?.bottom ?? null
      }) ?? null
    },
  }), [inSource, runSourceHistory])

  return (
    <div
      className="idea-page-editor"
      onFocus={onCaretChange}
      onKeyDownCapture={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          event.stopPropagation()
          onFinish()
        }
      }}
    >
      {failed ? <p role="status">即时编辑未能载入，可以继续编辑 Markdown 源码。</p> : null}
      <div ref={host} className="idea-markdown-surface" hidden={inSource} />
      {inSource ? (
        <textarea
          ref={field}
          className="idea-page-source"
          aria-label="念头正文"
          placeholder={placeholder}
          value={text}
          spellCheck={false}
          autoCapitalize="off"
          onCompositionStart={() => sourceHistory.current?.endGroup()}
          onCompositionEnd={() => sourceHistory.current?.endGroup()}
          onKeyDown={(event) => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.nativeEvent.isComposing) return
            const key = event.key.toLowerCase()
            if (key !== 'z' && key !== 'y') return
            event.preventDefault()
            runSourceHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo')
          }}
          onChange={(event) => {
            const history = sourceHistory.current
            history?.record(event.target, (event.nativeEvent as InputEvent).inputType)
            onChange(event.target.value)
            if (history) onHistoryChange(history.availability)
          }}
        />
      ) : null}
    </div>
  )
}
