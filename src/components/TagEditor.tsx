import { useMemo, useState, type KeyboardEvent, type RefObject } from 'react'
import { Icon } from './Icon'
import { normalizeTags } from '../lib/tags'

interface TagEditorProps {
  value: string[]
  onChange: (tags: string[]) => void
  suggestions: string[]
  placeholder?: string
  id?: string
  inputRef?: RefObject<HTMLInputElement | null>
}

export function TagEditor({
  value,
  onChange,
  suggestions,
  placeholder = '加一个标签，回车确认',
  id,
  inputRef,
}: TagEditorProps) {
  const [input, setInput] = useState('')
  const keyword = input.trim().toLocaleLowerCase('zh-CN')
  const available = useMemo(
    () =>
      suggestions
        .filter(suggestion => suggestion.toLocaleLowerCase('zh-CN').includes(keyword))
        .filter(
          (suggestion) =>
            !value.some(
              (tag) => tag.toLocaleLowerCase('zh-CN') === suggestion.toLocaleLowerCase('zh-CN'),
            ),
        )
        .slice(0, 6),
    [keyword, suggestions, value],
  )

  const add = (raw: string) => {
    const next = normalizeTags([...value, raw])
    onChange(next)
    setInput('')
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault()
      if (input.trim()) add(input)
    }
    if (event.key === 'Backspace' && !input && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="tag-editor">
      {value.length ? (
        <div className="tag-editor-values">
          {value.map((tag) => (
            <span className="tag-chip tag-chip-editable" key={tag}>
              <span>{tag}</span>
              <button
                type="button"
                aria-label={`移除标签 ${tag}`}
                onClick={() => onChange(value.filter((item) => item !== tag))}
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <label className="tag-input-row">
        <span className="sr-only">标签</span>
        <Icon name="tag" size={15} className="tag-input-icon" />
        <input
          id={id}
          ref={inputRef}
          value={input}
          readOnly={value.length >= 12}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => {
            if (input.trim()) add(input)
          }}
          placeholder={value.length >= 12 ? '最多添加 12 个标签' : placeholder}
          maxLength={24}
          enterKeyHint="done"
        />
      </label>
      {available.length && value.length < 12 ? (
        <div className="tag-suggestions">
          <span className="tag-suggestions-label">{keyword ? '匹配' : '常用标签'}</span>
          {available.map((tag) => (
            <button
              type="button"
              className="tag-suggestion"
              key={tag}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => add(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
