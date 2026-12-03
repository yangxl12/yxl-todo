import { useRef } from 'react'
import { IconButton } from './Button'
import { Icon } from './Icon'

interface SearchFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

export function SearchField({ label, value, onChange }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="search-bar">
      <Icon name="search" size={19} />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onChange('')
          }
        }}
      />
      {value && (
        <IconButton label="清空搜索" icon="close"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => { onChange(''); input.current?.focus() }}
        />
      )}
    </div>
  )
}
