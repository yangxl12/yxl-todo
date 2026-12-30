// A card shows six lines. Allow room for Markdown delimiters, tables and
// wrapped paragraphs, but don't parse hundreds of invisible list items.
const MAX_CHARS = 900
const MAX_LINES = 12

export function previewSource(text: string) {
  if (text.length <= MAX_CHARS) return text
  const source = text.replace(/^(?:[ \t]*\r?\n)+/, '')
  if (source.length <= MAX_CHARS) return text
  const prefix = source.slice(0, MAX_CHARS)
  let lines = 0
  let end = 0
  for (const match of prefix.matchAll(/[^\r\n]+/g)) {
    if (match.index + match[0].length === prefix.length) break
    if (!match[0].trim()) continue
    end = match.index + match[0].length
    if (++lines === MAX_LINES || (end >= 320 && /^\r?\n[ \t]*\r?\n/.test(prefix.slice(end)))) break
  }

  // A reference or footnote can depend on a definition after the excerpt.
  // Keep inline images intact, including data URLs longer than the card.
  if (prefix.includes('[') && (/!\[[^\]]*\]\(data:/i.test(prefix) ||
    /(?:^|\n)[ \t>]*\[[^\n]*\]:/.test(text))) return text
  if (lines === MAX_LINES || end >= 320) return prefix.slice(0, end)
  // An autolink must not turn into a different, truncated destination.
  if (/(?:https?:\/\/|www\.|@)\S*$/i.test(prefix)) return text
  // Keep a long first paragraph visible. Avoid splitting a surrogate pair.
  return /[\uD800-\uDBFF]$/.test(prefix) ? prefix.slice(0, -1) : prefix
}

export const plainParagraph = /^[\p{L}\p{N}][\p{L}\p{N} \u3000-\u303f\uff01-\uff60]*$/u
