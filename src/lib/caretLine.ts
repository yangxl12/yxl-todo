/**
 * Where the caret's line sits, in viewport coordinates, inside a textarea that
 * grows with its text.
 *
 * Text fields expose no caret rectangle — `getSelection()` returns nothing for
 * them — so the only way to know is to lay the text before the caret out again
 * in a hidden twin of the field and read its height back. The twin is built
 * once and reused, and only ever measured when the caller has a reason to ask.
 */
let twin: HTMLDivElement | null = null

function getTwin(): HTMLDivElement {
  if (!twin) {
    twin = document.createElement('div')
    twin.setAttribute('aria-hidden', 'true')
    twin.style.cssText =
      'position:absolute;top:0;left:-9999px;display:none;visibility:hidden;' +
      'pointer-events:none;box-sizing:content-box;margin:0;padding:0;border:0;' +
      'white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;' +
      'contain:layout style;'
    document.body.appendChild(twin)
  }
  return twin
}

/** The zero-width space keeps a box for a caret that sits on an empty line. */
const CARET_MARK = '\u200b'

export function caretLineBottom(field: HTMLTextAreaElement): number | null {
  const caret = field.selectionStart
  if (caret === null) return null
  const style = window.getComputedStyle(field)
  const lineHeight = Number.parseFloat(style.lineHeight)
  const paddingLeft = Number.parseFloat(style.paddingLeft) || 0
  const paddingRight = Number.parseFloat(style.paddingRight) || 0
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  const box = field.getBoundingClientRect()
  const width = box.width - paddingLeft - paddingRight
  if (!Number.isFinite(lineHeight) || lineHeight <= 0 || width <= 0) return null

  const el = getTwin()
  el.style.width = `${width}px`
  el.style.fontFamily = style.fontFamily
  el.style.fontSize = style.fontSize
  el.style.fontWeight = style.fontWeight
  el.style.fontStyle = style.fontStyle
  el.style.fontVariant = style.fontVariant
  el.style.letterSpacing = style.letterSpacing
  el.style.wordSpacing = style.wordSpacing
  el.style.setProperty('text-autospace', style.getPropertyValue('text-autospace'))
  el.style.lineBreak = style.lineBreak
  el.style.lineHeight = style.lineHeight
  el.style.textIndent = style.textIndent
  el.style.textTransform = style.textTransform
  el.style.tabSize = style.tabSize
  el.style.direction = style.direction
  el.textContent = field.value.slice(0, caret) + CARET_MARK
  el.style.display = 'block'
  const height = el.getBoundingClientRect().height
  el.style.display = 'none'

  // The field grows to its content, so the twin's height is the caret's line
  // bottom inside it — minus scrollTop, which a growing field never has.
  return box.top + paddingTop - field.scrollTop + height
}
