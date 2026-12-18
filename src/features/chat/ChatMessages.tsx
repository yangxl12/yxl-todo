import { memo } from 'react'
import { Button } from '../../components/Button'
import { CopyButton } from '../../components/CopyButton'
import { Icon } from '../../components/Icon'
import type { ChatMessage } from '../../lib/types'
import { ChatMarkdown } from './ChatMarkdown'

export const ChatMessages = memo(function ChatMessages({ messages, ideaExists, onIdea }: {
  messages: ChatMessage[]
  ideaExists: (id: string) => boolean
  onIdea: (id: string, text: string) => void
}) {
  return (
    <ol className="chat-messages" aria-label="消息" aria-live="polite">
      {messages.map((message) => {
        const saved = message.role === 'assistant' && ideaExists(message.id)
        return (
          <li className={`chat-message chat-message-${message.role}`} key={message.id}>
            {message.role === 'user' ? (
              <p className="chat-user-text">
                <span className="sr-only">你：</span>{message.content}
              </p>
            ) : (
              <>
                <span className="chat-author"><Icon name="ai" size={17} />DeepSeek</span>
                <ChatMarkdown text={message.content} />
                <div className="chat-message-actions">
                  <CopyButton text={message.content} label="复制回复" />
                  <Button className="chat-save-idea" size="small" variant="ghost"
                    icon={saved ? 'arrowUpRight' : 'notes'} onClick={() => onIdea(message.id, message.content)}>
                    {saved ? '查看念头' : '存为念头'}
                  </Button>
                </div>
              </>
            )}
          </li>
        )
      })}
    </ol>
  )
})
