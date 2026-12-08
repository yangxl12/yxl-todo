import { Activity, useLayoutEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { useToast } from '../../components/Toast'
import { useApp } from '../../lib/store'
import { ChatHistory } from './ChatHistory'
import { ChatThread } from './ChatThread'
import type { ChatSession } from './useChat'

interface ChatViewProps {
  id?: string
  historyOpen: boolean
  session: ChatSession
  onSelect: (id?: string) => void
  onHistory: () => void
  onOpenIdea: (id: string) => void
  onSettings: () => void
}

const ideaIdFor = (messageId: string) => `ai-${messageId}`

export default function ChatView({ id, historyOpen, session, onSelect, onHistory, onOpenIdea, onSettings }: ChatViewProps) {
  const { data, dispatch, getData, flushSave } = useApp()
  const { showToast } = useToast()
  const [removeId, setRemoveId] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  const current = data.chats.find((chat) => chat.id === id)
  const connected = Boolean(data.prefs.apiKey.trim())
  const savedIdeas = new Set(data.ideas.map((idea) => idea.id))

  useLayoutEffect(() => {
    const column = root.current?.closest<HTMLElement>('.app-column')
    const viewport = window.visualViewport
    if (!column || !viewport) return
    const fit = () => {
      if (viewport.scale !== 1) return
      column.style.setProperty('--chat-viewport', `${viewport.height}px`)
      column.style.setProperty('--chat-viewport-top', `${viewport.offsetTop}px`)
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      column.style.removeProperty('--chat-viewport')
      column.style.removeProperty('--chat-viewport-top')
    }
  }, [])

  const send = (text: string) => {
    if (current) {
      if (session.send(current.id, text)) return true
    } else {
      const nextId = session.start(text)
      if (nextId) {
        onSelect(nextId)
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
    if (id === removeId) onSelect()
    await flushSave()
  }

  return (
    <div className="chat-view" ref={root}>
      <header className="chat-header">
        <h1>{historyOpen ? '对话记录' : 'AI 对话'}</h1>
        {!historyOpen ? (
          <div className="chat-actions">
            <IconButton icon="history" label="对话记录" onClick={onHistory} />
            {current ? <IconButton icon="trash" label="删除当前对话" onClick={() => setRemoveId(current.id)} /> : null}
            <Button size="small" variant="secondary" icon="plus" onClick={() => onSelect()}>新对话</Button>
          </div>
        ) : null}
      </header>
      {historyOpen ? <ChatHistory chats={data.chats} currentId={id} onSelect={onSelect} /> : null}
      <Activity mode={historyOpen ? 'hidden' : 'visible'}>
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
      </Activity>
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
