import { useDeferredValue, useId, useMemo, useState } from 'react'
import { IconButton } from '../../components/Button'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { MoreRows, ROWS_PER_PAGE } from '../../components/MoreRows'
import type { ChatConversation } from '../../lib/types'
import { chatTitle } from './chatContext'
import { normalizeSearch as normalize } from '../search/searchText'

interface ChatHistoryProps {
  chats: ChatConversation[]
  currentId?: string
  onSelect: (id: string) => void
  onRemove: (id: string) => void
}

export function ChatHistory({ chats, currentId, onSelect, onRemove }: ChatHistoryProps) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(ROWS_PER_PAGE)
  const previewId = useId()
  const term = useDeferredValue(normalize(query.trim()))
  const [cache] = useState(() => new WeakMap<ChatConversation, string[]>())
  const results = useMemo(() => term ? chats.filter(chat => {
    let fields = cache.get(chat)
    if (!fields) {
      fields = [
        normalize(chat.source?.kind === 'idea' ? chat.source.content : chat.source?.title ?? ''),
        ...chat.messages.map(message => normalize(message.content)),
      ]
      cache.set(chat, fields)
    }
    return fields.some(field => field.includes(term))
  }) : chats, [cache, chats, term])

  return (
    <section className="chat-history" aria-label="对话记录">
      <header className="history-head">
        <h2>全部对话<span className="collection-count tabular">{results.length}</span></h2>
        {chats.length > 0 && (
          <label className="history-filter">
            <Icon name="search" size={18} />
            <input type="search" aria-label="搜索对话" placeholder="搜索对话" value={query} onChange={event => {
              setQuery(event.target.value)
              setLimit(ROWS_PER_PAGE)
            }} />
          </label>
        )}
      </header>
      {results.length ? (
        <ul>
          {results.slice(0, limit).map((chat, index) => {
            const title = chatTitle(chat).replace(/\s+/g, ' ')
            const idea = chat.source?.kind === 'idea'
            const fire = chat.source && !idea
            const last = chat.messages.at(-1)
            const preview = last && chat.messages.length > 1
              ? last.content.slice(0, 130).replace(/^#{1,6}\s+/, '').replace(/\s+/g, ' ')
              : '等待回复'
            return (
              <li key={chat.id}>
                <div className="history-entry">
                  <span className={fire ? 'history-symbol is-fire' : 'history-symbol'}>
                    <Icon name={fire ? 'flame' : idea ? 'notes' : 'ai'} size={19} />
                  </span>
                  <div className="history-copy">
                    <button type="button" className="history-item" aria-current={currentId === chat.id ? 'true' : undefined}
                      aria-label={fire ? `火种解读：${title}` : title} aria-describedby={`${previewId}-${index}`}
                      onClick={() => onSelect(chat.id)}>{title}</button>
                    <span id={`${previewId}-${index}`}>{preview}</span>
                  </div>
                </div>
                <IconButton label={`删除对话「${title.slice(0, 20)}」`} icon="trash" size={17}
                  aria-haspopup="dialog" onClick={() => onRemove(chat.id)} />
              </li>
            )
          })}
        </ul>
      ) : <EmptyState compact icon={term ? 'search' : 'history'} title={term ? '没有匹配的对话' : '暂无对话'}
        body={term ? '试试简短的关键词。' : '发送第一条消息后，对话会保存在这里。'} />}
      <MoreRows limit={limit} total={results.length} onLimit={setLimit} />
    </section>
  )
}
