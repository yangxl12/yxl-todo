import { Slice, type Fragment } from '@milkdown/kit/prose/model'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorProps } from '@milkdown/kit/prose/view'
import type { Parser } from '@milkdown/kit/transformer'

const markdownHint = /[#*_~>+\[|`-]|^\d+[.)]\s/m

function hasFormatting(content: Fragment) {
  let formatted = false
  content.descendants((node) => {
    if (node.marks.length || !['paragraph', 'text', 'hardbreak'].includes(node.type.name)) {
      formatted = true
    }
    return !formatted
  })
  return formatted
}

function parseFormatted(parse: Parser, text: string, paste = false) {
  try {
    let doc = parse(text)
    const first = doc.firstChild
    // A copied response may have a single Markdown fence around the document.
    // Leave ordinary code samples and fences inside the response alone.
    if (paste && doc.childCount === 1 && first?.type.name === 'code_block' &&
        /^(md|markdown)$/i.test(first.attrs.language)) {
      const inner = parse(first.textContent)
      if (hasFormatting(inner.content)) doc = inner
    }
    if (!hasFormatting(doc.content)) return null

    // Only paragraphs can join the text around the cursor. Opening a heading
    // or list here would merge its first line into the preceding paragraph.
    return new Slice(doc.content,
      doc.firstChild?.type.name === 'paragraph' ? 1 : 0,
      doc.lastChild?.type.name === 'paragraph' ? 1 : 0)
  } catch {
    return null
  }
}

function clipboardMarkdown(data: DataTransfer, htmlSlice: Slice) {
  const html = data.getData('text/html')
  if (data.files.length || html.includes('data-pm-slice')) return ''
  const markdown = data.getData('text/markdown')
  if (markdown) return markdown

  const text = data.getData('text/plain')
  if (!markdownHint.test(text)) return ''
  const editorData = data.getData('vscode-editor-data')
  if (editorData) {
    try {
      const language = JSON.parse(editorData)?.mode
      return language === 'markdown' || language === 'plaintext' ? text : ''
    } catch {
      return ''
    }
  }
  if (!html || !hasFormatting(htmlSlice.content)) return text

  // Some clipboard producers wrap raw Markdown in <pre> or styled spans.
  // Prefer existing rich HTML when its visible text is already formatted.
  if (htmlSlice.content.childCount === 1 && htmlSlice.content.firstChild?.type.spec.code) {
    const language = /<(?:pre|code)\b[^>]*?(?:data-language=["']|language-)([\w+#.-]+)/i.exec(html)?.[1]
    if (language && !/^(md|markdown|plaintext|text)$/i.test(language)) return ''
    return text
  }
  // A styled HTML preview can also omit the original Markdown markers.
  // List numbers alone are ambiguous: browsers add them to copied rich lists.
  if (/^ {0,3}#{1,6}\s|(\*\*|__|~~|`).+?\1|\[[^\]\n]+\]\(|^\|.+\|/m.test(text)) return text
  const visible = htmlSlice.content.textBetween(0, htmlSlice.content.size, '\n', '\n')
  return /^ {0,3}(?:[-+*>]|\d+[.)])\s/m.test(visible) ? text : ''
}

export function markdownInput(getParser: () => Parser): Pick<EditorProps, 'handleTextInput' | 'handlePaste'> {
  return {
    handlePaste(view, event, htmlSlice) {
      const data = event.clipboardData
      const { $from } = view.state.selection
      if (!data || $from.parent.type.spec.code || $from.marks().some((mark) => mark.type.spec.code)) return false
      const text = clipboardMarkdown(data, htmlSlice)
      if (!text) return false
      const slice = parseFormatted(getParser(), text, true)
      if (!slice) return false
      view.dispatch(view.state.tr.replaceSelection(slice)
        .setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
      return true
    },

    handleTextInput(view, from, to, text, insertText) {
      // Some keyboards insert a whole phrase in one event. Milkdown's mark
      // rules assume only the final character is missing from the document.
      if (text.length < 2 || view.composing || !markdownHint.test(text)) return false
      const { state } = view
      const pos = state.doc.resolve(from)
      const wholeLine = pos.parent.type.name === 'paragraph' && from === pos.start() && to === pos.end()
      const slice = parseFormatted(getParser(), text)
      if (slice && !pos.parent.type.spec.code && !(state.storedMarks ?? pos.marks()).length &&
          (wholeLine || slice.content.firstChild?.type.name === 'paragraph')) {
        const range = TextSelection.create(state.doc, from, to)
        view.dispatch(state.tr.setSelection(range).replaceSelection(slice).scrollIntoView())
      } else {
        view.dispatch(insertText())
      }
      return true
    },
  }
}
