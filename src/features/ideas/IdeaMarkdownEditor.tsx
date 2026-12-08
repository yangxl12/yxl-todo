import { editorViewCtx } from '@milkdown/kit/core'
import { Selection } from '@milkdown/kit/prose/state'
import { setMarkdown } from '@milkdown/kit/utils'
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { caretLineBottom } from '../../lib/caretLine'
import { createIdeaEditor } from './ideaEditor'

export interface IdeaEditorHandle {
  focus(): void
  caretBottom(): number | null
}

interface IdeaMarkdownEditorProps {
  ref: Ref<IdeaEditorHandle>
  text: string
  placeholder: string
  composing: boolean
  source: boolean
  onChange: (text: string) => void
  onCaretChange: () => void
  onFinish: () => void
}

export function IdeaMarkdownEditor({
  ref, text, placeholder, composing, source, onChange, onCaretChange, onFinish,
}: IdeaMarkdownEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const editor = useRef<ReturnType<typeof createIdeaEditor> | null>(null)
  const shownText = useRef(text)
  const handlers = useRef({ text, source, onChange, onCaretChange })
  const [failed, setFailed] = useState(false)
  const inSource = source || failed

  useLayoutEffect(() => {
    handlers.current = { text, source, onChange, onCaretChange }
    if (inSource || editor.current === null || shownText.current === text) return
    shownText.current = text
    editor.current.editor.action(setMarkdown(text, { addToHistory: false }))
  }, [text, source, inSource, onChange, onCaretChange])

  useLayoutEffect(() => {
    const element = host.current!
    const mount = document.createElement('div')
    element.appendChild(mount)
    const startText = handlers.current.text
    const instance = createIdeaEditor(mount, startText, placeholder)
    let mounted = true
    instance.on((listener) => {
      listener.markdownUpdated((_ctx, markdown) => {
        if (!mounted || handlers.current.source) return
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
      if (current.text !== startText) instance.editor.action(setMarkdown(current.text, { addToHistory: false }))
      if (current.source || (!composing && !window.matchMedia('(hover: hover) and (pointer: fine)').matches)) return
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
  }, [composing, placeholder])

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

  useImperativeHandle(ref, () => ({
    focus() {
      if (inSource) field.current?.focus({ preventScroll: true })
      else editor.current?.editor.action((ctx) => ctx.get(editorViewCtx).focus())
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
  }), [inSource])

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
          onChange={(event) => onChange(event.target.value)}
        />
      ) : null}
    </div>
  )
}
