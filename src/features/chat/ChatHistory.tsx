import type { ChatConversation } from '../../lib/types'

interface ChatHistoryProps {
  chats: ChatConversation[]
  currentId?: string
  onSelect: (id: string) => void
}

export function ChatHistory({ chats, currentId, onSelect }: ChatHistoryProps) {
  return (
    <section className="chat-history" aria-label="对话记录">
      {chats.length ? (
        <ul>
          {chats.map((chat) => (
            <li key={chat.id}>
              <button type="button" aria-current={currentId === chat.id ? 'true' : undefined} onClick={() => onSelect(chat.id)}>
                {chat.source ? <span className="sr-only">火种解读：</span> : null}
                <span>{(chat.source?.title ?? chat.messages[0].content).replace(/\s+/g, ' ')}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p>暂无对话</p>}
    </section>
  )
}
