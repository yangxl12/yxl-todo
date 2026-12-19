import { Slice, type Fragment } from '@milkdown/kit/prose/model'
import type { Parser } from '@milkdown/kit/transformer'
import { normalizeIdeaMarkdown } from './normalizeIdeaMarkdown'

function hasFormatting(content: Fragment, ignoreListMarkers = false) {
  let formatted = false
  content.descendants((node) => {
    if (ignoreListMarkers && ['ordered_list', 'bullet_list', 'list_item'].includes(node.type.name)) return true
    if (node.marks.length || !['paragraph', 'text', 'hardbreak'].includes(node.type.name)) {
      formatted = true
    }
    return !formatted
  })
  return formatted
}

// Only paragraphs can join the text around the cursor. Opening a heading
// or list here would merge its first line into the preceding paragraph.
function formattedSlice(content: Fragment) {
  return new Slice(content,
    content.firstChild?.type.name === 'paragraph' ? 1 : 0,
    content.lastChild?.type.name === 'paragraph' ? 1 : 0)
}

export function parseFormatted(parse: Parser, text: string) {
  try {
    let doc = parse(normalizeIdeaMarkdown(text))
    const first = doc.firstChild
    // A copied response may have a single Markdown fence around the document.
    if (doc.childCount === 1 && first?.type.name === 'code_block' &&
        /^(md|markdown)$/i.test(first.attrs.language)) {
      const inner = parse(normalizeIdeaMarkdown(first.textContent))
      if (hasFormatting(inner.content)) doc = inner
    }
    return hasFormatting(doc.content) ? formattedSlice(doc.content) : null
  } catch {
    return null
  }
}

function codeLanguage(data: DataTransfer, html: string) {
  const editorData = data.getData('vscode-editor-data')
  if (editorData) {
    try {
      const mode = JSON.parse(editorData)?.mode
      if (typeof mode === 'string' && mode) return mode
    } catch {
      // Invalid optional metadata should not hide the selected text.
    }
  }
  return /<(?:pre|code)\b[^>]*?(?:data-language=["']|language-)([\w+#.-]+)/i.exec(html)?.[1]
}

export function transferSlice(parse: Parser, data: DataTransfer, original: Slice) {
  const markdown = data.getData('text/markdown') || data.getData('text/x-markdown')
  if (markdown) return parseFormatted(parse, markdown)
  if (data.files.length) return null

  const html = data.getData('text/html')
  const { content } = original
  const code = content.childCount === 1 && content.firstChild?.type.spec.code
  const language = codeLanguage(data, code ? html : '')
  if (language && !/^(?:md|mdx|markdown|plaintext|text)$/i.test(language)) return null

  // Use the editor's parsed text for HTML-only clipboards, including <pre>
  // and highlighted spans. Let the Markdown parser decide which syntax works.
  const text = data.getData('text/plain') || content.textBetween(0, content.size, '\n', '\n')
  if (!text) return null
  const parsed = parseFormatted(parse, text)
  if (!html || code || !hasFormatting(content)) return parsed

  // Browsers generate numbering in the plain representation of a rich list.
  // Keep its links and marks, and keep block boundaries when appending HTML.
  if (parsed && (hasFormatting(parsed.content, true) || !/<(?:ol|ul)\b/i.test(html))) return parsed
  if (html.includes('data-pm-slice') || !content.firstChild?.isBlock) return null
  return formattedSlice(content)
}
