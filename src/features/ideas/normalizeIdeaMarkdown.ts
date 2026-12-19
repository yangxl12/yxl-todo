import type { Nodes } from 'mdast'
import { fromMarkdown } from 'mdast-util-from-markdown'

// Saving literal Markdown in a rich text editor can produce "\##", "\-"
// and "\*\*text\*\*". Only restore block prefixes and paired delimiters.
function restoreMarkers(source: string) {
  return source
    .replace(/^[\u200b\ufeff]+(?=[\\#*_~>+\[|`\d-]|$)/gm, '')
    .replace(/^( {0,3})\\(#(?:\\?#){0,5}|[-+*>])(?=\s|$)/gm,
      (_, indent, marker) => indent + marker.replaceAll('\\', ''))
    .replace(/^( {0,3}\d{1,9})\\([.)])(?=\s)/gm, '$1$2')
    .replace(/^( {0,3}(?:#{1,6}|[-+*>]|\d{1,9}[.)]))[\u00a0\u202f\u3000\u200b\ufeff]+/gm, '$1 ')
    .replace(/^( {0,3}[-+*] \[[ xX]\])[\u00a0\u202f\u3000]+/gm, '$1 ')
    .replace(/(?<!\\)(\\`|\\\*\\?\*|\\_\\?_|\\~\\?~|\\\*)(\S[^\r\n]*?)(?<!\\)\1/g,
      (_, marker, body) => {
        const delimiter = marker.replaceAll('\\', '')
        return delimiter + body + delimiter
      })
}

export function normalizeIdeaMarkdown(text: string) {
  if (!/\\[#*_~>+`.)-]|[\u00a0\u200b\u202f\u3000\ufeff]/.test(text)) return text

  // Skip code, links and HTML by source position. Re-serializing the tree
  // here would change unrelated syntax and whitespace in existing notes.
  let result = ''
  let cursor = 0
  function visit(node: Nodes) {
    if (node.type === 'code' || node.type === 'inlineCode' || node.type === 'html' ||
        node.type === 'link' || node.type === 'image' || node.type === 'definition') {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start == null || end == null) return
      result += restoreMarkers(text.slice(cursor, start)) + text.slice(start, end)
      cursor = end
    } else if ('children' in node) {
      node.children.forEach(visit)
    }
  }
  visit(fromMarkdown(text))
  return result + restoreMarkers(text.slice(cursor))
}
