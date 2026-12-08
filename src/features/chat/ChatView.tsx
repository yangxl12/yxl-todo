import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { useToast } from '../../components/Toast'
import { useApp } from '../../lib/store'
import type { ChatConversation } from '../../lib/types'
import { cx } from '../../lib/utils'
import { ChatThread } from './ChatThread'
import type { ChatSession } from './useChat'

interface ChatViewProps {
  id?: string
  session: ChatSession
  onSelect: (id?: string) => void
  onOpenIdea: (id: string) => void
  onSettings: () => void
}

function chatTitle(chat: ChatConversation) {
  return (chat.source?.title ?? chat.messages[0].content).replace(/\s+/g, ' ')
}

const ideaIdFor = (messageId: string) => `ai-${messageId}`

export default function ChatView({ id, session, onSelect, onOpenIdea, onSettings }: ChatViewProps) {
  const { data, dispatch, getData, flushSave } = useApp()
  const { showToast } = useToast()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [removeId, setRemoveId] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  const current = data.chats.find((chat) => chat.id === id)
  const connected = Boolean(data.prefs.apiKey.trim())
  const savedIdeas = new Set(data.ideas.map((idea) => idea.id))

  useEffect(() => {
    const column = root.current?.closest<HTMLElement>('.app-column')
    const viewport = window.visualViewport
    if (!column || !viewport) return
    const fit = () => {
      if (viewport.scale === 1) column.style.setProperty('--chat-viewport', `${Math.round(viewport.height)}px`)
    }
    fit()
    viewport.addEventListener('resize', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      column.style.removeProperty('--chat-viewport')
    }
  }, [])

  const choose = (next?: string) => {
    setHistoryOpen(false)
    onSelect(next)
  }

  const send = (text: string) => {
    if (current) {
      if (session.send(current.id, text)) return true
    } else {
      const nextId = session.start(text)
      if (nextId) {
        choose(nextId)
        return true
      }
    }
    showToast('消息未能保存，请重试。', { tone: 'error' })
    return false
  }

  const saveIdea = async (messageId: string, text: string) => {
    const ideaId = ideaIdFor(messageId)
    if (getData().ideas.some((idea) => idea.id === ideaId)) {
      onOpenIdea(ideaId)
      return
    }
    const now = Date.now()
    const recorded = dispatch({ type: 'idea/add', idea: {
      id: ideaId, text, tags: [], pinned: false, pinnedAt: null, createdAt: now, updatedAt: now,
    } })
    if (recorded && await flushSave()) {
      showToast('已存为念头', { actionLabel: '查看', onAction: () => onOpenIdea(ideaId) })
    } else {
      showToast('念头未能保存，请重试。', { tone: 'error' })
    }
  }

  const remove = async () => {
    if (!removeId || !session.remove(removeId)) {
      showToast('对话未能删除，请重试。', { tone: 'error' })
      return false
    }
    if (id === removeId) choose()
    await flushSave()
  }

  return (
    <div className="chat-view" ref={root}>
      <header className="chat-header">
        <h1>AI 对话</h1>
        <div className="chat-actions">
          <IconButton
            className="chat-history-toggle"
            icon="history"
            label="对话记录"
            aria-expanded={historyOpen}
            aria-controls="chat-history"
            onClick={() => setHistoryOpen(!historyOpen)}
          />
          {current ? <IconButton icon="trash" label="删除当前对话" onClick={() => setRemoveId(current.id)} /> : null}
          <Button size="small" variant="secondary" icon="plus" onClick={() => choose()}>新对话</Button>
        </div>
      </header>
      <div className="chat-layout">
        <aside id="chat-history" className={cx('chat-history', historyOpen && 'is-open')} aria-label="对话记录">
          <h2>对话记录</h2>
          {data.chats.length ? (
            <ul>
              {data.chats.map((chat) => (
                <li key={chat.id}>
                  <button type="button" aria-current={id === chat.id ? 'true' : undefined} onClick={() => choose(chat.id)}>
                    {chat.source ? <span className="sr-only">火种解读：</span> : null}
                    <span>{chatTitle(chat)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p>暂无对话</p>}
        </aside>
        <ChatThread
          key={id ?? 'new'}
          chat={current}
          missing={Boolean(id && !current)}
          connected={connected}
          reply={current && session.replies.get(current.id)}
          ideaExists={(messageId) => savedIdeas.has(ideaIdFor(messageId))}
          onIdea={(messageId, text) => void saveIdea(messageId, text)}
          onSend={send}
          onRetry={() => { if (current) session.retry(current.id) }}
          onStop={() => { if (current) session.stop(current.id) }}
          onSettings={onSettings}
        />
      </div>
      <ConfirmSheet
        open={Boolean(removeId)}
        title="删除这段对话？"
        description="这段对话及其消息将从本机移除。"
        confirmLabel="删除对话"
        onConfirm={remove}
        onClose={() => setRemoveId(undefined)}
      />
    </div>
  )
}
