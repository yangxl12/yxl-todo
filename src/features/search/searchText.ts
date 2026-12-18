/** Keep matching in the worker and emphasis in the UI on the same Unicode form. */
export const normalizeSearch = (text: string) => text.normalize('NFKC').toLocaleLowerCase('zh-CN')

// A cropped line must not start or end in the middle of a surrogate pair.
export function safeOffset(text: string, index: number) {
  return index > 0 && /[\uDC00-\uDFFF]/.test(text.charAt(index)) ? index - 1 : index
}

// Expanding and combining characters can cancel out in the total length.
function offsetsAlign(text: string, normalized: string) {
  return text.length === normalized.length && !/\p{M}/u.test(text)
}

// A compatibility character can expand (e.g. … becomes three dots). Calculate
// the original offset only when a long title needs to be cropped around a hit.
export function originalOffset(text: string, normalized: string, offset: number) {
  if (offset === 0 || offsetsAlign(text, normalized)) return offset
  let low = 0
  let high = text.length
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (normalizeSearch(text.slice(0, middle)).length <= offset) low = middle
    else high = middle - 1
  }
  return low
}

/** A result snippet is short. Mark the original glyphs, including combining accents. */
export function matchMarks(text: string, terms: string[]) {
  const normalized = normalizeSearch(text)
  const hits = new Uint8Array(normalized.length)
  for (const word of terms) {
    if (!word) continue
    let at = normalized.indexOf(word)
    while (at >= 0) {
      hits.fill(1, at, at + word.length)
      at = normalized.indexOf(word, at + word.length)
    }
  }
  if (offsetsAlign(text, normalized)) return hits
  const marks = new Uint8Array(text.length)
  let offset = 0
  for (const { 0: glyph, index } of text.matchAll(/.\p{M}*/gsu)) {
    const end = offset + normalizeSearch(glyph).length
    if (hits.subarray(offset, end).includes(1)) marks.fill(1, index, index + glyph.length)
    offset = end
  }
  return marks
}
