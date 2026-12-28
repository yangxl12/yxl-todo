import { useEffect, useState } from 'react'
import { usePolishRun } from './usePolishRun'
import { useApp } from '../../lib/store'
import type { PolishMode } from '../../lib/polishPrompts'
import { PolishResult } from './PolishResult'
import { ACTION_LABELS, PolishActions, type PolishAction } from './PolishActions'
import { ThinkingToggle } from '../../components/ThinkingToggle'
import { SecretInput } from '../../components/SecretInput'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Modal'
import { Icon } from '../../components/Icon'
import { cx } from '../../lib/utils'

interface AiPolishSheetProps {
  open: boolean
  onClose: () => void
  onAfterClose: () => void
  sourceText: string
  onApply: (text: string) => void
  onChat: () => void
}

export function AiPolishSheet({
  open,
  onClose,
  onAfterClose,
  sourceText,
  onApply,
  onChat,
}: AiPolishSheetProps) {
  const { data, dispatch } = useApp()
  const [thinking, setThinking] = useState(false)
  const { output, start: run, stop, cancel, reset } = usePolishRun(open)
  const { state: runState, content, input, error } = output
  const [keyDraft, setKeyDraft] = useState('')
  const [keyTask, setKeyTask] = useState<PolishMode | 'change' | null>(null)
  const [showOriginal, setShowOriginal] = useState(false)
  const apiKey = data.prefs.apiKey.trim()

  useEffect(() => {
    if (!open) return
    setThinking(false)
    setKeyDraft('')
    setKeyTask(null)
    setShowOriginal(false)
  }, [open])

  const isRunning = runState === 'running'
  const keyAction = error?.kind === 'auth' ? input?.mode : keyTask
  const hasText = Boolean(sourceText.trim())

  const back = () => {
    reset()
    setKeyTask(null)
    setKeyDraft('')
  }

  const start = (action: PolishAction, key = apiKey) => {
    if (!hasText || isRunning) return
    if (action === 'chat') {
      onChat()
      return
    }
    setShowOriginal(false)
    if (!key) {
      setKeyTask(action)
      return
    }
    void run({ apiKey: key, mode: action, text: sourceText, thinking })
  }

  const saveKey = () => {
    const key = keyDraft.trim()
    if (!key || !keyAction) return
    if (key !== apiKey) dispatch({ type: 'prefs/update', patch: { apiKey: key } })
    back()
    if (keyAction !== 'change') start(keyAction, key)
  }

  const unchanged = runState === 'done' && content === input?.text.trim()
  const canReplace = runState === 'done' && !unchanged && input?.text === sourceText
  const handleApply = () => {
    if (!canReplace || !content) return
    onApply(content)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={() => {
        cancel()
        onClose()
      }}
      onAfterClose={onAfterClose}
      title="AI 润色"
      subtitle={input || keyAction === 'change' ? undefined : '原文将由 DeepSeek 优化或总结。'}
      titleId="ai-polish-title"
      panelClassName="ai-sheet"
      bodyClassName="ai-sheet-body"
      closeOnBackdrop={!isRunning}
      footer={
        !input && !keyAction ? null : isRunning ? (
          <>
            <span className="ai-running-note" role="status">
              <span className="typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {thinking && !content ? '正在思考…' : input?.mode === 'summarize' ? '正在总结…' : '正在优化…'}
            </span>
            <Button variant="secondary" onClick={stop}>
              停下
            </Button>
          </>
        ) : (
          <>
            <Button className="ai-back" variant="ghost" icon="arrowLeft" onClick={back}>
              返回
            </Button>
            {keyAction ? (
              <Button variant="primary" onClick={saveKey} disabled={!keyDraft.trim()}>
                {keyAction === 'change' ? '保存密钥' : ACTION_LABELS[keyAction]}
              </Button>
            ) : input && (
              <Button variant={canReplace ? 'secondary' : 'primary'} onClick={() => start(input.mode)} disabled={!hasText}>
                {runState === 'done' ? '再来一版' : '再试一次'}
              </Button>
            )}
            {canReplace && <Button variant="primary" onClick={handleApply}>替换原文</Button>}
          </>
        )
      }
    >
      <div className="ai-context">
        <button
          type="button"
          className="ai-context-toggle"
          onClick={() => setShowOriginal((value) => !value)}
          aria-expanded={showOriginal}
        >
          <span>
            <Icon name="notes" size={14} /> 查看原文
          </span>
          <span className="ai-context-date tabular">{sourceText.trim().length} 字</span>
          <Icon name="chevronDown" size={14} className={cx('chevron', showOriginal && 'is-up')} />
        </button>
        {showOriginal ? <p className="ai-original-text">{sourceText}</p> : null}
      </div>

      {keyAction ? (
        <div className="ai-key-setup">
          <div className="ai-key-copy">
            <p className="ai-key-title">
              <Icon name="key" size={15} />
              {apiKey ? '更换 DeepSeek 密钥' : 'DeepSeek API Key'}
            </p>
            <p>密钥仅保存在本机，不随备份导出。</p>
          </div>
          <SecretInput autoFocus aria-label="DeepSeek API Key" value={keyDraft}
            onChange={event => setKeyDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) saveKey()
            }} />
          <div className="ai-key-actions">
            <a
              className="text-link"
              href="https://platform.deepseek.com/api_keys"
              target="_blank"
              rel="noreferrer"
            >
              获取密钥
              <Icon name="external" size={13} />
            </a>
          </div>
        </div>
      ) : input ? <PolishResult output={output} unchanged={unchanged} /> : (
        <>
          <PolishActions hasText={hasText} onAction={start} />
          <div className="polish-preferences">
            <ThinkingToggle checked={thinking} disabled={false} onChange={setThinking} />
            <button type="button" className="ai-key-change" onClick={() => setKeyTask('change')}>
              {apiKey ? '更换密钥' : '配置密钥'}
            </button>
          </div>
        </>
      )}

      {error ? (
        <div className="ai-error" role="alert">
          <Icon name="alert" size={17} />
          <div>
            <p>{error.message}</p>
            {error.kind === 'balance' ? (
              <a
                className="text-action"
                href="https://platform.deepseek.com/top_up"
                target="_blank"
                rel="noreferrer"
              >
                查看 DeepSeek 余额
                <Icon name="external" size={12} />
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {!hasText ? (
        <p className="inline-note">先写下一点内容，再让 AI 帮你润色。</p>
      ) : null}
    </Sheet>
  )
}
