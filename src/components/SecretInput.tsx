import { useState, type ComponentPropsWithRef } from 'react'
import { IconButton } from './Button'

/** Keep the visibility control local to the field, even when several sheets are open. */
export function SecretInput(props: Omit<ComponentPropsWithRef<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="secret-field">
      <input type={visible ? 'text' : 'password'} autoComplete="off" spellCheck={false}
        autoCapitalize="none" placeholder="sk-…" {...props} />
      <IconButton label={visible ? '隐藏密钥' : '显示密钥'} icon={visible ? 'eyeOff' : 'eye'}
        onClick={() => setVisible(value => !value)} />
    </div>
  )
}
