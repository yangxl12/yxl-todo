import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import type { ChatConversation, ChatMessage } from '../../lib/types'
import { ChatMarkdown } from './ChatMarkdown'
import type { ChatSession } from './useChat'

interface ChatThreadProps {
  chat?: ChatConversation
  missing: boolean
  connected: boolean
  replies: ChatSession['replies']
  ideaExists: (messageId: string) => boolean
  onIdea: (messageId: string, text: string) => void
  onSend: (text: string) => boolean
  onRetry: () => void
  onStop: () => void
  onSettings: () => void
}

const ChatMessages = memo(function ChatMessages({ messages, ideaExists, onIdea }: {
  messages: ChatMessage[]
  ideaExists: ChatThreadProps['ideaExists']
  onIdea: ChatThreadProps['onIdea']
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
                <span className="sr-only">AI：</span>
                <ChatMarkdown text={message.content} />
                <Button className="chat-save-idea" size="small" variant="ghost"
                  icon={saved ? 'arrowUpRight' : 'notes'} onClick={() => onIdea(message.id, message.content)}>
                  {saved ? '查看念头' : '存为念头'}
                </Button>
              </>
            )}
          </li>
        )
      })}
    </ol>
  )
})

export function ChatThread({
  chat, missing, connected, replies, ideaExists, onIdea, onSend, onRetry, onStop, onSettings,
}: ChatThreadProps) {
  const [draft, setDraft] = useState('')
  const scrollArea = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const reply = useSyncExternalStore(replies.subscribe, () => chat && replies.get(chat.id))
  const running = Boolean(reply?.running)
  const waiting = chat?.messages.at(-1)?.role === 'user'
  const canSend = connected && !running && Boolean(draft.trim())

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (area && follow.current) area.scrollTop = area.scrollHeight
  }, [chat?.messages, reply])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (canSend && onSend(draft.trim())) {
      follow.current = true
      setDraft('')
    }
  }

  return (
    <section className="chat-thread" aria-label="当前对话">
      <div
        className="chat-scroll"
        ref={scrollArea}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget
          follow.current = scrollHeight - scrollTop - clientHeight < 80
        }}
      >
        {chat ? (
          <div className="chat-transcript">
            {chat.source ? (
              <details className="chat-source">
                <summary>
                  <Icon name="spark" size={15} />
                  <span>{chat.source.title}</span>
                  <Icon name="chevronDown" size={14} />
                </summary>
                <p>{chat.source.content}</p>
              </details>
            ) : null}
            <ChatMessages messages={chat.messages} ideaExists={ideaExists} onIdea={onIdea} />
            {waiting ? (
              <div className="chat-pending">
                {reply?.text ? <ChatMarkdown text={reply.text} /> : null}
                {running && !reply?.text ? <p role="status">正在生成回复…</p> : null}
                {!running && connected ? (
                  <div className="chat-retry">
                    {reply?.notice ? <p role="status">{reply.notice}</p> : null}
                    <Button size="small" variant="secondary" icon={reply?.notice ? 'refresh' : 'ai'} onClick={onRetry}>
                      {reply?.notice ? '重试回复' : '继续生成'}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="chat-empty">
            <Icon name="ai" size={64} />
            <p>{missing ? '找不到这段对话' : '开始一段对话'}</p>
          </div>
        )}
      </div>

      <div className="chat-compose">
        {!connected ? (
          <div className="chat-connect">
            <span>连接 DeepSeek 后即可使用 AI 对话。</span>
            <Button size="small" variant="secondary" onClick={onSettings}>配置 API Key</Button>
          </div>
        ) : null}
        <form className="chat-form" onSubmit={submit}>
          <textarea
            aria-label="输入消息"
            placeholder="输入消息"
            rows={1}
            value={draft}
            disabled={!connected}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }}
          />
          {running ? (
            <IconButton className="chat-send" icon="stop" label="停止生成" onClick={onStop} />
          ) : (
            <IconButton className="chat-send" icon="arrowUp" label="发送消息" aria-keyshortcuts="Control+Enter Meta+Enter" type="submit" disabled={!canSend} />
          )}
        </form>
      </div>
    </section>
  )
}
