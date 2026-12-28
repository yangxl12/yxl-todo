import { Icon, type IconName } from '../../components/Icon'
import type { PolishMode } from '../../lib/polishPrompts'

export type PolishAction = PolishMode | 'chat'

export const ACTION_LABELS: Record<PolishAction, string> = {
  optimize: '优化内容',
  summarize: '总结内容',
  chat: '跳转 AI',
}

const ACTIONS: { action: PolishAction; icon: IconName; hint: string }[] = [
  { action: 'optimize', icon: 'edit', hint: '纠正错漏，删去冗余，理清逻辑' },
  { action: 'summarize', icon: 'notes', hint: '把核心要点提炼成一段话' },
  { action: 'chat', icon: 'ai', hint: '带上这条念头，向 AI 自由提问' },
]

interface PolishActionsProps {
  hasText: boolean
  onAction: (action: PolishAction) => void
}

export function PolishActions({ hasText, onAction }: PolishActionsProps) {
  return (
    <div className="polish-actions" role="group" aria-label="润色方式">
      {ACTIONS.map(({ action, icon, hint }) => (
        <button key={action} type="button" className={`polish-action polish-${action}`}
          aria-label={ACTION_LABELS[action]} aria-describedby={`polish-${action}-hint`}
          disabled={!hasText} onClick={() => onAction(action)}>
          <span className="polish-action-icon"><Icon name={icon} size={20} /></span>
          <span>
            <span className="polish-action-label">{ACTION_LABELS[action]}</span>
            <span className="polish-action-hint" id={`polish-${action}-hint`}>{hint}</span>
          </span>
          <Icon name={action === 'chat' ? 'arrowUpRight' : 'chevronRight'} size={17} />
        </button>
      ))}
    </div>
  )
}
