import { Activity, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconButton } from '../../components/Button'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { useToast } from '../../components/Toast'
import { useApp } from '../../lib/store'
import type { IdeaChatSource } from '../../lib/types'
import { chatTitle } from './chatContext'
import { ChatHistory } from './ChatHistory'
import { ChatThread } from './ChatThread'
import type { ChatSession } from './useChat'

interface ChatViewProps {
  id?: string
  ideaId?: string
  historyOpen: boolean
  backActions: HTMLDivElement | null
  session: ChatSession
  onSelect: (id?: string) => void
  onOpenIdea: (id: string) => void
  onSettings: () => void
}

export default function ChatView({ id, ideaId, historyOpen, backActions, session, onSelect, onOpenIdea, onSettings }: ChatViewProps) {
  const { data, dispatch, getData, flushSave } = useApp()
  const { showToast } = useToast()
  const [removeId, setRemoveId] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  const deletedFromHistory = useRef<string>(undefined)
  const removing = data.chats.find(chat => chat.id === removeId)
  const current = data.chats.find((chat) => chat.id === id)
  // 输入可能还在等待写入，进入对话时从最新的编辑内容取一次原文。
  const pendingSource = useMemo<IdeaChatSource | undefined>(() => {
    if (!ideaId) return
    const idea = getData().ideas.find(item => item.id === ideaId)
    return idea && { kind: 'idea', content: idea.text }
  }, [getData, ideaId])
  const draftId = ideaId ? `idea:${ideaId}` : id
  const connected = Boolean(data.prefs.apiKey.trim())
  const savedIdeas = useMemo(() => new Set(data.ideas.map((idea) => idea.id)), [data.ideas])
  const ideaExists = useCallback((messageId: string) => savedIdeas.has(`ai-${messageId}`), [savedIdeas])

  // Back from history may point at the conversation just removed on that page.
  useLayoutEffect(() => {
    if (!historyOpen && id && id === deletedFromHistory.current && !current) onSelect()
  }, [current, historyOpen, id, onSelect])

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
      const nextId = session.start(text, pendingSource)
      if (nextId) {
        onSelect(nextId)
        return true
      }
    }
    showToast('消息未能保存，请重试。', { tone: 'error' })
    return false
  }

  const saveIdea = useCallback(async (messageId: string, text: string) => {
    const ideaId = `ai-${messageId}`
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
  }, [dispatch, flushSave, getData, onOpenIdea, showToast])

  const remove = async () => {
    if (!removeId || !session.remove(removeId)) {
      showToast('对话未能删除，请重试。', { tone: 'error' })
      return false
    }
    if (id === removeId) {
      if (historyOpen) deletedFromHistory.current = id
      else onSelect()
    }
    if (!(await flushSave())) showToast('删除操作未能保存，请重试。', { tone: 'error' })
  }

  return (
    <div className="chat-view" ref={root}>
      <h1 className="sr-only">{historyOpen ? '对话记录' : 'AI 对话'}</h1>
      {!historyOpen && current && backActions ? createPortal(
        <IconButton icon="trash" label="删除当前对话" aria-haspopup="dialog" onClick={() => setRemoveId(current.id)} />,
        backActions,
      ) : null}
      {historyOpen ? <ChatHistory chats={data.chats} currentId={id} onSelect={onSelect} onRemove={setRemoveId} /> : null}
      <Activity mode={historyOpen ? 'hidden' : 'visible'}>
        <ChatThread
          key={id ? `chat-${id}` : draftId ?? 'new'}
          draftId={draftId}
          drafts={session.drafts}
          chat={current}
          pendingSource={pendingSource}
          missing={Boolean((id && !current) || (ideaId && !pendingSource))}
          connected={connected}
          replies={session.replies}
          ideaExists={ideaExists}
          onIdea={saveIdea}
          onSend={send}
          onRetry={() => { if (current) session.retry(current.id) }}
          onStop={() => { if (current) session.stop(current.id) }}
          onSettings={onSettings}
        />
      </Activity>
      <ConfirmSheet
        open={Boolean(removeId)}
        title="删除这段对话？"
        description={
          <div className="delete-preview">
            <p>{removing && chatTitle(removing).slice(0, 140)}</p>
            <small>对话将从本机永久删除，已保存的念头会保留。</small>
          </div>
        }
        confirmLabel="删除对话"
        onConfirm={remove}
        onClose={() => setRemoveId(undefined)}
      />
    </div>
  )
}
