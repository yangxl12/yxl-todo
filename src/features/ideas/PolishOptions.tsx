import { ThinkingToggle } from '../../components/ThinkingToggle'
import type { PolishMode, PolishStyle } from '../../lib/polishPrompts'
import { cx } from '../../lib/utils'

const MODES: Array<{ value: PolishMode; label: string; hint: string }> = [
  { value: 'clear', label: '理顺', hint: '理清语序' },
  { value: 'concise', label: '收紧', hint: '删去重复' },
  { value: 'literary', label: '文气', hint: '调整节奏' },
]

const STYLES: Array<{ value: PolishStyle; label: string; hint: string }> = [
  { value: 'cold', label: '冷硬', hint: '短句直接' },
  { value: 'plain', label: '极简', hint: '用词简省' },
  { value: 'own', label: '本色', hint: '保留口气' },
]

export function modeName(mode: PolishMode): string {
  return MODES.find((item) => item.value === mode)?.label ?? '理顺'
}

export function styleName(style: PolishStyle): string {
  return STYLES.find((item) => item.value === style)?.label ?? '冷硬'
}

interface PolishOptionsProps {
  mode: PolishMode
  style: PolishStyle
  thinking: boolean
  disabled: boolean
  onMode: (mode: PolishMode) => void
  onStyle: (style: PolishStyle) => void
  onThinking: (value: boolean) => void
}

export function PolishOptions({ mode, style, thinking, disabled, onMode, onStyle, onThinking }: PolishOptionsProps) {
  return (
    <div className="ai-controls">
      <div className="mode-grid" role="group" aria-label="润色方式">
        {MODES.map(item => (
          <button type="button" key={item.value} aria-pressed={mode === item.value} disabled={disabled}
            className={cx('mode-card', mode === item.value && 'is-selected')} onClick={() => onMode(item.value)}>
            <span className="mode-name">{item.label}</span>
            <span className="mode-hint">{item.hint}</span>
          </button>
        ))}
      </div>
      {mode === 'literary' && (
        <div className="style-row" role="group" aria-label="文风">
          {STYLES.map(item => (
            <button type="button" key={item.value} aria-pressed={style === item.value} disabled={disabled}
              className={cx('style-chip', style === item.value && 'is-selected')} onClick={() => onStyle(item.value)}>
              <span className="style-name">{item.label}</span>
              <span className="style-master">{item.hint}</span>
            </button>
          ))}
        </div>
      )}
      <ThinkingToggle checked={thinking} disabled={disabled} onChange={onThinking} />
    </div>
  )
}
