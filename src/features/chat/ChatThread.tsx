import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { isMac } from '../../lib/utils'
import { ChatMessages } from './ChatMessages'
import { useChatComposer } from './useChatComposer'
import { ChatWelcome } from './ChatWelcome'
import type { ChatConversation, IdeaChatSource } from '../../lib/types'
import { ChatMarkdown } from './ChatMarkdown'
import type { ChatSession } from './useChat'

interface ChatThreadProps {
  draftId?: string
  drafts: ChatSession['drafts']
  chat?: ChatConversation
  pendingSource?: IdeaChatSource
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

function ChatReference({ source, expanded = false }: { source: NonNullable<ChatConversation['source']>; expanded?: boolean }) {
  const isIdea = source.kind === 'idea'
  return (
    <details className={isIdea ? 'chat-source is-idea' : 'chat-source'} open={expanded}>
      <summary>
        <Icon name={isIdea ? 'notes' : 'spark'} size={15} />
        <span>{isIdea ? `引用念头 · ${source.content.trim().length} 字` : source.title}</span>
        <Icon name="chevronDown" size={14} />
      </summary>
      <p>{source.content}</p>
    </details>
  )
}

export function ChatThread({
  draftId, drafts, chat, pendingSource, missing, connected, replies, ideaExists, onIdea, onSend, onRetry, onStop, onSettings,
}: ChatThreadProps) {
  const { composer, draft, changeDraft } = useChatComposer(drafts, draftId)
  const [showLatest, setShowLatest] = useState(false)
  const scrollArea = useRef<HTMLDivElement>(null)
  const follow = useRef(!pendingSource)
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
            {chat.source && <ChatReference source={chat.source} />}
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
        ) : pendingSource ? (
          <div className="chat-idea-preview">
            <ChatReference source={pendingSource} expanded />
            <p>发送问题时，DeepSeek 会同时收到这条念头。</p>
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
            placeholder={chat ? '继续聊聊…' : pendingSource ? '围绕这条念头提问…' : '输入消息…'}
            autoFocus={Boolean(pendingSource)}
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
