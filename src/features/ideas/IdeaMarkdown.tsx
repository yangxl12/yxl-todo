import type { Parent } from 'mdast'
import { memo, useId } from 'react'
import Markdown, { defaultUrlTransform } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly'
import remarkGfm from 'remark-gfm'
import { normalizeIdeaMarkdown } from './normalizeIdeaMarkdown'

const imageDataUrl = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/i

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

export default memo(function IdeaMarkdown({ text }: { text: string }) {
  const id = useId()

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
        {normalizeIdeaMarkdown(text)}
      </Markdown>
    </div>
  )
})
