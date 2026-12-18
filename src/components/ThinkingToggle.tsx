import { cx } from '../lib/utils'
import { Icon } from './Icon'

interface ThinkingToggleProps {
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}

export function ThinkingToggle({ checked, disabled, onChange }: ThinkingToggleProps) {
  return (
    <label className={cx('think-toggle', checked && 'is-on')}>
      <span className="think-toggle-copy">
        <span className="think-toggle-title"><Icon name="spark" size={16} />深思</span>
        <span className="think-toggle-hint">推理更充分，等待时间更长</span>
      </span>
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} disabled={disabled} />
      <span className="switch" aria-hidden="true" />
    </label>
  )
}
