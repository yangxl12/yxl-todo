import { useEffect, useRef, useState } from 'react'
import { CopyButton } from '../../components/CopyButton'
import { Icon } from '../../components/Icon'
import type { TokenUsage } from '../../lib/deepseek'
import { cx, formatNumber } from '../../lib/utils'
import { modeName, styleName } from './PolishOptions'
import type { RunOutput } from './usePolishRun'

function usageLine(usage: TokenUsage | null): string | null {
  if (!usage) return null
  const parts = [`${formatNumber(usage.totalTokens)}\u00a0tokens`]
  if (usage.reasoningTokens) parts.push(`思考\u00a0${formatNumber(usage.reasoningTokens)}`)
  if (usage.promptTokens > 0 && usage.cacheHitTokens > 0) {
    parts.push(`缓存\u00a0${Math.round((usage.cacheHitTokens / usage.promptTokens) * 100)}%`)
  }
  return parts.join(' · ')
}

export function PolishResult({ output, unchanged }: { output: RunOutput; unchanged: boolean }) {
  const { state: runState, input, content, usage, reasoning } = output
  const isRunning = runState === 'running'
  const [showReasoning, setShowReasoning] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const outputRef = useRef<HTMLDivElement>(null)
  const block = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isRunning) {
      setShowReasoning(false)
      setCopyFailed(false)
    }
    if (isRunning || runState === 'done' || runState === 'truncated') {
      block.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [isRunning, runState])

  useEffect(() => {
    const node = outputRef.current
    if (isRunning && node && node.scrollHeight - node.scrollTop - node.clientHeight < 100) {
      node.scrollTop = node.scrollHeight
    }
  }, [content, isRunning])

  if (!input || !(isRunning || content.trim() || runState === 'stopped')) return null
  return (
    <div className="ai-result-block" ref={block}>
      <div className="ai-result-head">
        <span className="field-label">
          落笔 · {modeName(input.mode)}
          {input.mode === 'literary' ? ` · ${styleName(input.style ?? 'cold')}` : ''}
        </span>
        {runState === 'done' ? (
          <span className="ai-done-mark">
            <Icon name="checkCircle" size={14} /> 完成
          </span>
        ) : runState === 'stopped' ? (
          <span className="ai-done-mark is-muted">已停下</span>
        ) : null}
      </div>

      {reasoning ? (
        <div className={cx('reasoning-box', showReasoning && 'is-open')}>
          <button
            type="button"
            className="reasoning-toggle"
            onClick={() => setShowReasoning((value) => !value)}
            aria-expanded={showReasoning}
          >
            <span>
              <Icon name="bulb" size={14} />
              {isRunning && !content ? '正在思考' : '思考过程'}
              <span className="reasoning-count tabular">{reasoning.length} 字</span>
            </span>
            <Icon name="chevronDown" size={14} className={cx('chevron', showReasoning && 'is-up')} />
          </button>
          {showReasoning ? <div className="reasoning-text">{reasoning}</div> : null}
        </div>
      ) : null}

      {content || isRunning ? <div className="ai-output" ref={outputRef}>
        {content ? (
          <p className="ai-output-text">{content}</p>
        ) : (
          <div className="ai-writing-state" aria-hidden="true">
            <span className="ink-line" />
            <span className="ink-line ink-line-short" />
            <span className="ink-line ink-line-mid" />
          </div>
        )}
        {isRunning && content ? <span className="typing-caret" aria-hidden="true" /> : null}
      </div> : null}

      {unchanged ? <p className="inline-note">这次润色保留了原来的写法。</p> : null}

      {runState === 'truncated' ? (
        <p className="inline-note">
          只收到部分文字。可以复制片段，或重新润色。
        </p>
      ) : null}

      {!isRunning && content.trim() ? (
        <div className="ai-result-meta tabular">
          {copyFailed ? (
            <span className="field-error" role="alert">无法复制，请选中文字手动复制。</span>
          ) : <span>{usageLine(usage) ?? (runState === 'done' ? 'DeepSeek 已完成这次润色' : '润色片段')}</span>}
          <CopyButton text={content} label="复制润色结果" onResult={done => setCopyFailed(!done)} />
        </div>
      ) : null}
    </div>
  )
}
