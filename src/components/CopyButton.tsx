import { useEffect, useRef, useState } from 'react'
import { writeClipboard } from '../lib/clipboard'
import { cx } from '../lib/utils'
import { Icon } from './Icon'
import { useToast } from './Toast'

interface CopyButtonProps {
  text: string
  label?: string
  onResult?: (copied: boolean) => void
}

export function CopyButton({ text, label = '复制', onResult }: CopyButtonProps) {
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const copy = async () => {
    const done = await writeClipboard(text)
    onResult?.(done)
    if (!done) {
      setCopied(false)
      if (!onResult) showToast('复制没有成功，可以手动选中文字。', { tone: 'error' })
      return
    }
    setCopied(true)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setCopied(false)
      timer.current = null
    }, 1800)
  }

  return (
    <button
      type="button"
      className={cx('copy-button', copied && 'is-copied')}
      onClick={copy}
      aria-label={copied ? '已复制' : label}
      title={copied ? '已复制' : label}
    >
      <Icon name={copied ? 'check' : 'copy'} size={17} />
      <span className="sr-only" aria-live="polite">
        {copied ? '已复制' : ''}
      </span>
    </button>
  )
}
