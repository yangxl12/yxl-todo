import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { isMac } from '../../lib/utils'
import { ChatMessages } from './ChatMessages'
import { useChatComposer } from './useChatComposer'
import { ChatWelcome } from './ChatWelcome'
import type { ChatConversation } from '../../lib/types'
import { ChatMarkdown } from './ChatMarkdown'
import type { ChatSession } from './useChat'

interface ChatThreadProps {
  id?: string
  drafts: ChatSession['drafts']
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

export function ChatThread({
  id, drafts, chat, missing, connected, replies, ideaExists, onIdea, onSend, onRetry, onStop, onSettings,
}: ChatThreadProps) {
  const { composer, draft, changeDraft } = useChatComposer(drafts, id)
  const [showLatest, setShowLatest] = useState(false)
  const scrollArea = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const reply = useSyncExternalStore(replies.subscribe, () => chat && replies.get(chat.id))
  const running = Boolean(reply?.running)
  const waiting = chat?.messages.at(-1)?.role === 'user'
  const canSend = connected && !running && Boolean(draft.trim())

  const scrollToLatest = () => {
    const area = scrollArea.current
    if (!area) return
    area.scrollTop = area.scrollHeight
    follow.current = true
    setShowLatest(false)
  }

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (!area) return
    const observer = new ResizeObserver(() => {
      if (follow.current) area.scrollTop = area.scrollHeight
    })
    observer.observe(area)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (chat && area && follow.current) area.scrollTop = area.scrollHeight
  }, [chat, reply])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (canSend && onSend(draft.trim())) {
      follow.current = true
      setShowLatest(false)
      changeDraft('')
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
          setShowLatest(!follow.current)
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
                {running && !reply?.text && (
                  <p className="chat-writing" role="status">
                    <Icon name="ai" size={18} />正在生成回复<span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
                  </p>
                )}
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
          <ChatWelcome missing={missing} onPrompt={prompt => {
            changeDraft(draft.trim() ? `${prompt.trimEnd()}\n${draft}` : prompt)
            composer.current?.focus()
          }} />
        )}
      </div>

      <div className="chat-compose">
        {chat && showLatest && (
          <IconButton className="chat-latest" icon="arrowDown" label="回到最新消息" onClick={scrollToLatest} />
        )}
        {!connected ? (
          <div className="chat-connect">
            <span>连接 DeepSeek 后即可发送</span>
            <Button size="small" variant="ghost" onClick={onSettings}>配置 API Key</Button>
          </div>
        ) : null}
        <form className="chat-form" onSubmit={submit}>
          <textarea
            ref={composer}
            aria-label="输入消息"
            placeholder={chat ? '继续聊聊…' : '输入消息…'}
            rows={1}
            value={draft}
            onChange={(event) => changeDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.nativeEvent.isComposing || event.keyCode === 229) return
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }}
          />
          {connected && !running && !draft.includes('\n') && (
            <kbd aria-hidden="true">{isMac() ? '⌘' : 'Ctrl'} + Enter</kbd>
          )}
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
