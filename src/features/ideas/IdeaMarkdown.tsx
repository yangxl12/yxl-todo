import type { Parent } from 'mdast'
import { memo, useId } from 'react'
import Markdown, { defaultUrlTransform } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly'
import remarkGfm from 'remark-gfm'
import { normalizeIdeaMarkdown } from './normalizeIdeaMarkdown'

const imageDataUrl = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/i
const plainParagraph = /^[\p{L}\p{N}][\p{L}\p{N} \u3000-\u303f\uff01-\uff60]*$/u

function previewSource(text: string) {
  if (text.length <= 900) return text
  const boundary = /\r?\n[ \t]*\r?\n/g
  boundary.lastIndex = 480
  const end = boundary.exec(text)?.index ?? Infinity
  if (end > 900) return text
  const excerpt = text.slice(0, end)
  // Fenced code can contain blank lines. Reference links and footnotes can
  // depend on definitions later in the document.
  if (/(?:```|~~~)/.test(excerpt) || /(?:^|\n)[ \t>]*\[[^\n]*\]:/.test(text)) return text
  return excerpt
}

function renderMarkdownBreaks() {
  // The editor uses a standalone <br /> to preserve an empty paragraph.
  function renderBreaks(parent: Parent) {
    parent.children.forEach((node, index) => {
      if (node.type === 'html' && /^<br\s*\/?>$/i.test(node.value.trim())) {
        parent.children[index] = { type: 'break' }
      } else if ('children' in node) {
        renderBreaks(node)
      }
    })
  }
  return renderBreaks
}

export const IdeaMarkdown = memo(function IdeaMarkdown({ text }: { text: string }) {
  const id = useId()

  if (plainParagraph.test(text)) {
    return <div className="idea-card-text idea-markdown prose"><p>{text.trimEnd()}</p></div>
  }

  return (
    <div className="idea-card-text idea-markdown prose">
      <Markdown
        remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkBreaks, renderMarkdownBreaks]}
        remarkRehypeOptions={{ clobberPrefix: `note-${id}-` }}
        urlTransform={(url, key) => key === 'src' && imageDataUrl.test(url) ? url : defaultUrlTransform(url)}
        components={{
          a: ({ node, href, children }) => {
            const footnote = node?.properties.dataFootnoteRef || node?.properties.dataFootnoteBackref
            return footnote && href ? (
              <a href={href} onClick={(event) => {
                event.preventDefault()
                document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView({ block: 'nearest' })
              }}>{children}</a>
            ) : (
              <a href={href || undefined} target="_blank" rel="noreferrer">{children}</a>
            )
          },
          img: ({ src, alt, title }) => src
            ? <img src={src} alt={alt ?? ''} title={title} loading="lazy" referrerPolicy="no-referrer" />
            : alt,
          table: ({ children }) => <div className="prose-table"><table>{children}</table></div>,
        }}
      >
        {normalizeIdeaMarkdown(previewSource(text))}
      </Markdown>
    </div>
  )
})
