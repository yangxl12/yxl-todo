import { useEffect, useState } from 'react'
import type { DeepSeekError } from '../../lib/deepseek'
import type { PolishMode, PolishStyle } from '../../lib/polishPrompts'
import { POLISH_MODEL } from '../../lib/models'
import { usePolishRun } from './usePolishRun'
import { useApp } from '../../lib/store'
import { PolishResult } from './PolishResult'
import { PolishOptions } from './PolishOptions'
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
}

export function AiPolishSheet({
  open,
  onClose,
  onAfterClose,
  sourceText,
  onApply,
}: AiPolishSheetProps) {
  const { data, dispatch } = useApp()
  const [mode, setMode] = useState<PolishMode>('clear')
  const [style, setStyle] = useState<PolishStyle>('cold')
  const [thinking, setThinking] = useState(false)
  const { output, start: run, stop, cancel } = usePolishRun(open)
  const { state: runState, content, input } = output
  const [dismissedError, setDismissedError] = useState<DeepSeekError | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  const [keyEditing, setKeyEditing] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const requestError = output.error !== dismissedError ? output.error : null
  const error = requestError?.message
  const errorKind = requestError?.kind
  const apiKey = data.prefs.apiKey
  const hasKey = Boolean(apiKey)

  useEffect(() => {
    if (!open) return
    setMode('clear')
    setStyle('cold')
    setThinking(false)
    setKeyDraft('')
    setKeyEditing(false)
    setShowOriginal(false)
    setDismissedError(null)
  }, [open])

  const isRunning = runState === 'running'
  const editingKey = !hasKey || keyEditing
  const key = (editingKey ? keyDraft : apiKey).trim()
  const canStart = !isRunning && Boolean(key && sourceText.trim())

  const start = () => {
    if (!canStart) return
    if (key !== apiKey) dispatch({ type: 'prefs/update', patch: { apiKey: key } })
    setKeyEditing(false)
    setDismissedError(null)
    void run({ apiKey: key, mode, style, text: sourceText, thinking })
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
      title="让文字更靠近你"
      subtitle="开始润色时，原文将发送给 DeepSeek。"
      titleId="ai-polish-title"
      panelClassName="ai-sheet"
      bodyClassName="ai-sheet-body"
      closeOnBackdrop={!isRunning}
      footer={
        canReplace ? (
          <>
            <Button variant="ghost" icon="refresh" onClick={start} disabled={!canStart}>
              再来一版
            </Button>
            <Button variant="primary" icon="check" onClick={handleApply}>
              替换原文
            </Button>
          </>
        ) : isRunning ? (
          <>
            <span className="ai-running-note" role="status">
              <span className="typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {thinking ? '正在思考…' : '正在润色…'}
            </span>
            <Button variant="secondary" onClick={stop}>
              停下
            </Button>
          </>
        ) : (
          <>
            <span className="ai-footer-hint">{hasKey && !editingKey ? POLISH_MODEL.name : '请填写 API Key'}</span>
            <Button
              variant="primary"
              icon="spark"
              onClick={start}
              disabled={!canStart}
            >
              {runState === 'done' ? '再来一版' : runState === 'stopped' ? '重新落笔'
                : runState === 'error' || runState === 'truncated' ? '再试一次' : '开始润色'}
            </Button>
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

      {editingKey ? (
        <div className="ai-key-setup">
          <div className="ai-key-copy">
            <p className="ai-key-title">
              <Icon name="key" size={15} />
              {hasKey ? '更换 DeepSeek 密钥' : 'DeepSeek API Key'}
            </p>
            <p>开始润色后，密钥仅保存在本机。</p>
          </div>
          <SecretInput aria-label="DeepSeek API Key" value={keyDraft}
            onChange={event => {
              setKeyDraft(event.target.value)
              if (errorKind === 'auth') setDismissedError(requestError)
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && canStart) {
                event.preventDefault()
                start()
              }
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
            {hasKey ? (
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  setKeyEditing(false)
                  setKeyDraft('')
                  setDismissedError(requestError)
                }}
              >
                取消更换
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <PolishOptions mode={mode} style={style} thinking={thinking} disabled={isRunning}
        onMode={setMode} onStyle={setStyle} onThinking={setThinking} />
      {hasKey && !editingKey && !isRunning && errorKind !== 'auth' && (
        <button type="button" className="ai-key-change" onClick={() => {
          setKeyEditing(true)
          setKeyDraft('')
        }}>更换密钥</button>
      )}

      <PolishResult output={output} unchanged={unchanged} />

      {error ? (
        <div className="ai-error" role="alert">
          <Icon name="alert" size={17} />
          <div>
            <p>{error}</p>
            {errorKind === 'auth' ? (
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  setKeyEditing(true)
                  setKeyDraft('')
                  setDismissedError(requestError)
                }}
              >
                更换密钥
              </button>
            ) : errorKind === 'balance' ? (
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

      {!sourceText.trim() ? (
        <p className="inline-note">先写下一点内容，再让 AI 帮你润色。</p>
      ) : null}
    </Sheet>
  )
}
