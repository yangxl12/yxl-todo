import { useCallback, useEffect, useRef, useState } from 'react'
import { chatText, DeepSeekError } from '../../lib/deepseek'
import { useApp } from '../../lib/store'
import type { ChatConversation, ChatMessage, FireChatSource } from '../../lib/types'
import { newId } from '../../lib/utils'

const CHAT_PROMPT = '你是拾焰的 AI 助手。以用户使用的语言直接、具体地回答，按需用 Markdown 组织正文。'
const FIRE_PROMPT = `${CHAT_PROMPT}
当前对话围绕一张「火种」卡片。把卡片资料作为待解读的素材。深入解释它的核心观点、为什么成立、适用边界和一个可执行的例子。
结合卡片类型展开：科学方法关注机制、证据与局限，燃句关注原意、语境与现实的对应。区分卡片所述与推断，不编造出处或研究。追问时直接回答所问。`

export interface ChatReply {
  running: boolean
  text: string
  notice?: string
}

const REPLY_INTERVAL_MS = 80

function createReplyStore() {
  const replies = new Map<string, ChatReply>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())
  return {
    get: (id: string) => replies.get(id),
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    show(id: string, reply?: ChatReply) {
      if (reply) replies.set(id, reply)
      else if (!replies.delete(id)) return
      notify()
    },
    clear() {
      if (!replies.size) return
      replies.clear()
      notify()
    },
  }
}

function userMessage(content: string): ChatMessage {
  return { id: newId(), role: 'user', content }
}

export function useChat() {
  const { dispatch, getData } = useApp()
  const [replies] = useState(createReplyStore)
  // Keep unsent text in this tab only. The undefined key belongs to a new conversation.
  const [drafts] = useState(() => new Map<string | undefined, string>())
  const requests = useRef(new Map<string, AbortController>())

  useEffect(() => {
    const reset = () => {
      for (const request of requests.current.values()) request.abort()
      requests.current.clear()
    }
    const onDataChanged = () => {
      reset()
      drafts.clear()
      replies.clear()
    }
    window.addEventListener('shiyan:data-changed', onDataChanged)
    return () => {
      reset()
      window.removeEventListener('shiyan:data-changed', onDataChanged)
    }
  }, [drafts, replies])

  const generate = useCallback(async (chat: ChatConversation) => {
    const { id, source } = chat
    const last = chat.messages.at(-1)
    const apiKey = getData().prefs.apiKey.trim()
    if (!apiKey || last?.role !== 'user' || requests.current.has(id)) return

    const request = new AbortController()
    requests.current.set(id, request)
    const isCurrent = () => requests.current.get(id) === request
    let pendingText = ''
    let replyTimer: number | undefined
    replies.show(id, { running: true, text: '' })
    try {
      const result = await chatText({
        apiKey,
        system: source ? FIRE_PROMPT : CHAT_PROMPT,
        messages: chat.messages.map(({ role, content }, index) => ({
          role,
          content: source && index === 0 ? `${content}\n\n火种卡片资料\n${source.content}` : content,
        })),
        thinking: Boolean(source && chat.messages.length === 1),
        maxTokens: 8192,
        signal: request.signal,
        onContent: (text) => {
          if (!isCurrent()) return
          pendingText = text
          if (replyTimer !== undefined) return
          replyTimer = window.setTimeout(() => {
            replyTimer = undefined
            if (isCurrent()) replies.show(id, { running: true, text: pendingText })
          }, REPLY_INTERVAL_MS)
        },
      })
      if (!isCurrent()) return
      if (result.status !== 'complete') {
        replies.show(id, {
          running: false,
          text: result.text,
          notice: result.status === 'stopped' ? '已停止生成。' : '回复未完整送达，可以重试。',
        })
        return
      }
      const saved = dispatch({
        type: 'chat/append', id, after: last.id,
        message: { id: newId(), role: 'assistant', content: result.text },
      })
      if (saved) replies.show(id)
      else replies.show(id, { running: false, text: result.text, notice: '回复未能保存，可以重试。' })
    } catch (error) {
      if (!isCurrent()) return
      const notice = error instanceof DeepSeekError && error.kind !== 'timeout'
        ? error.message
        : '这次没能收到回复，请稍后重试。'
      replies.show(id, { running: false, text: '', notice })
    } finally {
      window.clearTimeout(replyTimer)
      if (isCurrent()) requests.current.delete(id)
    }
  }, [dispatch, getData, replies])

  const start = useCallback((text: string, source?: FireChatSource) => {
    const chat: ChatConversation = { id: newId(), source, messages: [userMessage(text)] }
    if (!dispatch({ type: 'chat/add', chat })) return null
    void generate(chat)
    return chat.id
  }, [dispatch, generate])

  const send = (id: string, text: string) => {
    const { chats, prefs } = getData()
    const chat = chats.find((item) => item.id === id)
    const last = chat?.messages.at(-1)
    if (!chat || !last || requests.current.has(id) || !prefs.apiKey.trim()) return false
    const message = userMessage(text)
    if (!dispatch({ type: 'chat/append', id, after: last.id, message })) return false
    void generate({ ...chat, messages: [...chat.messages, message] })
    return true
  }

  const retry = (id: string) => {
    const chat = getData().chats.find((item) => item.id === id)
    if (chat) void generate(chat)
  }

  const stop = (id: string) => requests.current.get(id)?.abort()

  const remove = (id: string) => {
    if (!dispatch({ type: 'chat/remove', id })) return false
    drafts.delete(id)
    stop(id)
    requests.current.delete(id)
    replies.show(id)
    return true
  }

  return { replies, drafts, start, send, retry, stop, remove }
}

export type ChatSession = ReturnType<typeof useChat>
