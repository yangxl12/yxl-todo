import { Icon } from '../../components/Icon'

const STARTERS = [
  { icon: 'target', label: '拆解一个目标', text: '请帮我把这个目标拆成三个具体的行动，标出今天能做的第一步。我的目标是' },
  { icon: 'notes', label: '整理零散想法', text: '请把下面的想法整理成一份简短提纲，保留我的原意和语气。\n' },
  { icon: 'sun', label: '回顾今天', text: '请用三个简短的问题带我回顾今天，帮我选出明天最想完成的一件事。每次只问一个问题。' },
] as const

interface ChatWelcomeProps {
  missing: boolean
  onPrompt: (text: string) => void
}

export function ChatWelcome({ missing, onPrompt }: ChatWelcomeProps) {
  return (
    <div className="chat-empty">
      <svg className="chat-illustration" viewBox="0 0 170 110" aria-hidden="true">
        <defs>
          <linearGradient id="chat-blue" x2=".8" y2="1">
            <stop stopColor="#6b9cff"/><stop offset="1" stopColor="#294fee" />
          </linearGradient>
          <linearGradient id="chat-gold" x2=".8" y2="1">
            <stop stopColor="#ffda87"/><stop offset="1" stopColor="#ff9149" />
          </linearGradient>
        </defs>
        <ellipse cx="84" cy="99" rx="41" ry="4" fill="var(--accent-line)" opacity=".38" />
        <path d="M91 18h29q15 0 15 15v20q0 11-11 13l1 10-15-10H91q-15 0-15-15V33q0-15 15-15Z" fill="url(#chat-gold)" />
        <path d="M95 33h23m-23 9h15" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <path d="M54 29h34q18 0 18 18v15q0 18-18 18H65L48 92l1-13Q35 76 35 62V47q0-18 19-18Z" fill="url(#chat-blue)" />
        <path d="M69 36q1 16 17 18-16 2-17 18-2-16-18-18 16-2 18-18Z" fill="white" />
        <path d="M25 14v14m-7-7h14m108 60h8m-4-4v8" stroke="#729cfc" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="16" cy="68" r="3" fill="#ffb568" /><circle cx="152" cy="34" r="3" fill="#87aaff" />
      </svg>
      <h2>{missing ? '找不到这段对话' : '今天想聊点什么？'}</h2>
      <p>{missing ? '可以从这里开始一段新对话。' : '选个开头，或直接写下你的问题。'}</p>
      <div className="chat-starters" role="group" aria-label="快捷提问">
        {STARTERS.map(({ icon, label, text }) => (
          <button type="button" key={label} onClick={() => onPrompt(text)}>
            <Icon name={icon} size={18} />{label}<Icon name="arrowUpRight" size={15} />
          </button>
        ))}
      </div>
    </div>
  )
}
