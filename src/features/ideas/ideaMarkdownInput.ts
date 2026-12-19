import type { ResolvedPos } from '@milkdown/kit/prose/model'
import { TextSelection, type EditorState, type Selection } from '@milkdown/kit/prose/state'
import type { EditorProps, EditorView } from '@milkdown/kit/prose/view'
import type { Parser } from '@milkdown/kit/transformer'
import { parseFormatted, transferSlice } from './ideaMarkdownTransfer'

const markdownHint = /[#*_~>+\[|`=.-]/

function inCode(state: EditorState, pos: ResolvedPos) {
  const marks = pos.pos === state.selection.from ? state.storedMarks ?? pos.marks() : pos.marks()
  return pos.parent.type.spec.code || marks.some((mark) => mark.type.spec.code)
}

function insertMarkdown(view: EditorView, from: number, to: number, text: string, parse: Parser) {
  const { state } = view
  if (inCode(state, state.doc.resolve(from))) return false
  const slice = parseFormatted(parse, text)
  if (!slice) return false
  const tr = state.tr
  if (from !== state.selection.from || to !== state.selection.to) {
    tr.setSelection(TextSelection.create(state.doc, from, to))
  }
  view.dispatch(tr.replaceSelection(slice).scrollIntoView())
  return true
}

type InputProps = Pick<EditorProps, 'handleDOMEvents' | 'handleTextInput' | 'handlePaste' | 'handleDrop'>

export function markdownInput(getParser: () => Parser): InputProps {
  let composition: Selection | null = null
  return {
    handlePaste(view, event, original) {
      const data = event.clipboardData
      const { state } = view
      if (!data) return false
      if (inCode(state, state.selection.$from)) {
        const text = data.getData('text/plain')
        if (!text) return false
        view.dispatch(state.tr.insertText(text.replace(/\r\n?/g, '\n')).scrollIntoView())
        return true
      }
      const slice = transferSlice(getParser(), data, original)
      if (!slice) return false
      view.dispatch(state.tr.replaceSelection(slice)
        .setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
      return true
    },

    handleDrop(view, event, original) {
      if (view.dragging || !event.dataTransfer) return false
      const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
      if (!target || inCode(view.state, view.state.doc.resolve(target.pos))) return false
      const slice = transferSlice(getParser(), event.dataTransfer, original)
      if (!slice) return false
      view.dispatch(view.state.tr.replaceRange(target.pos, target.pos, slice).setMeta('uiEvent', 'drop'))
      view.focus()
      return true
    },

    handleDOMEvents: {
      beforeinput(view, event) {
        // A single multiline insert becomes several DOM mutations and never
        // reaches handleTextInput as a complete document.
        if (!event.cancelable || event.isComposing || event.inputType !== 'insertText' ||
            !event.data || !/[\r\n]/.test(event.data)) return false
        const { from, to } = view.state.selection
        if (!insertMarkdown(view, from, to, event.data, getParser())) return false
        event.preventDefault()
        return true
      },
      compositionstart() {
        composition = null
      },
      compositionupdate(view) {
        // ProseMirror synchronizes the native selection during compositionstart.
        composition ??= view.state.selection
      },
      compositionend(view, event) {
        const start = composition
        composition = null
        const text = event.data?.replace(/\r\n?/g, '\n')
        if (!start || !text || text.length < 2 || !markdownHint.test(text)) return
        // Wait until the DOM changes are committed. Chromium can reorder
        // delimiters across lines during composition, so use the IME result
        // only when it fits the changed range and both sides are untouched.
        setTimeout(() => {
          if (view.isDestroyed || view.composing) return
          const { doc } = view.state
          const before = start.$from.doc
          const from = start.from
          const to = start.to + doc.content.size - before.content.size
          if (from >= to || to > doc.content.size || doc.textBetween(from, to, '\n', '\n').length !== text.length ||
              !doc.content.cut(0, from).eq(before.content.cut(0, from)) ||
              !doc.content.cut(to).eq(before.content.cut(start.to))) return
          insertMarkdown(view, from, to, text, getParser())
        }, 0)
      },
    },

    handleTextInput(view, from, to, text, insertText) {
      // Milkdown's typing rules assume only the final character is missing.
      if (text.length < 2 || view.composing || !markdownHint.test(text)) return false
      if (!insertMarkdown(view, from, to, text, getParser())) view.dispatch(insertText())
      return true
    },
  }
}
