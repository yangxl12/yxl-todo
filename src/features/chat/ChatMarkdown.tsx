import { memo } from 'react'
import Markdown from 'react-markdown'
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly'
import remarkGfm from 'remark-gfm'

export const ChatMarkdown = memo(function ChatMarkdown({ text }: { text: string }) {
  return (
    <div className="chat-markdown prose">
      <Markdown
        remarkPlugins={[remarkGfm, remarkCjkFriendly]}
        skipHtml
        components={{
          img: ({ alt }) => alt ? <span>{alt}</span> : null,
          a: ({ href, children }) => href && /^https?:\/\//i.test(href)
            ? <a href={href} target="_blank" rel="noreferrer">{children}</a>
            : <span>{children}</span>,
          table: ({ children }) => <div className="prose-table"><table>{children}</table></div>,
        }}
      >
        {text}
      </Markdown>
    </div>
  )
})
