import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Modal'
import { ThinkingToggle } from '../../components/ThinkingToggle'
import { SecretInput } from '../../components/SecretInput'
import { DeepSeekError } from '../../lib/deepseek'
import { useApp } from '../../lib/store'
import { cx, formatNumber } from '../../lib/utils'
import { FIRE_AI_MODES, runFireAi, type FireAiMode, type FireAiOutput, type FireDraft, type FireEditableField } from './fireAi'

const LABELS: Record<FireEditableField, string> = {
  title: '做什么', summary: '为什么有用', practice: '现在就做', evidence: '研究依据', citation: '文献出处',
  body: '那一句话', attribution: '谁说的', source: '出自哪里', note: '白话一句', sourceUrl: '原文链接',
}

interface FireAssistantProps {
  open: boolean
  draft: FireDraft
  onClose: () => void
  onApply: (patch: FireAiOutput['patch']) => void
}

export function FireAssistant({ open, draft, onClose, onApply }: FireAssistantProps) {
  const { data, dispatch } = useApp()
  const [mode, setMode] = useState<FireAiMode>('polish')
  const [thinking, setThinking] = useState(false)
  const [result, setResult] = useState<FireAiOutput | null>(null)
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [replaceKey, setReplaceKey] = useState(false)
  const request = useRef<AbortController | null>(null)
  const keyRef = useRef<HTMLInputElement>(null)
  const needsKey = !data.prefs.apiKey || replaceKey

  useEffect(() => () => request.current?.abort(), [])

  const stop = () => {
    request.current?.abort()
    request.current = null
    setRunning(false)
  }

  const run = async () => {
    const apiKey = (needsKey ? keyDraft : data.prefs.apiKey).trim()
    if (!apiKey) {
      setError('请先填写 DeepSeek API Key。')
      keyRef.current?.focus()
      return
    }
    setRunning(true)
    setError('')
    const controller = new AbortController()
    request.current = controller
    try {
      const output = await runFireAi({ apiKey, mode, thinking, draft, signal: controller.signal })
      if (controller.signal.aborted) return
      if (needsKey) dispatch({ type: 'prefs/update', patch: { apiKey } })
      setReplaceKey(false)
      setResult(output)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof DeepSeekError && failure.kind === 'auth') setReplaceKey(true)
      setError(failure instanceof DeepSeekError ? failure.message : '优化失败，请稍后重试。')
    } finally {
      if (request.current === controller) {
        request.current = null
        setRunning(false)
      }
    }
  }

  return (
    <Sheet open={open} title={result ? '预览修改' : 'AI 优化'} titleId="fire-assistant-title"
      panelClassName="sheet-small" bodyClassName="ai-sheet-body" closeOnBackdrop={!running}
      onClose={() => { stop(); onClose() }}
      onAfterClose={() => { setResult(null); setError(''); setKeyDraft('') }}
      footer={result ? (
        <>
          <Button variant="ghost" onClick={() => setResult(null)}>重新选择</Button>
          <Button variant="primary" icon="check" onClick={() => onApply(result.patch)}>应用修改</Button>
        </>
      ) : (
        <Button variant="primary" icon={running ? 'close' : 'spark'} onClick={running ? stop : run}>
          {running ? '停止' : '开始优化'}
        </Button>
      )}>
      {result ? (
        <>
          <p className="field-hint" role="status">
            {result.change || '确认后将更新当前草稿。'}
            {result.usage && <span className="tabular"> · {formatNumber(result.usage.totalTokens)}&nbsp;tokens</span>}
          </p>
          <dl className="fire-changes">
            {(Object.keys(result.patch) as FireEditableField[]).map(field => (
              <div key={field}>
                <dt>{LABELS[field]}</dt>
                {draft[field].trim() && <dd><del>{draft[field]}</del></dd>}
                <dd>{result.patch[field]}</dd>
              </div>
            ))}
          </dl>
          {mode === 'research' && <p className="field-hint">引用和文献请核实后再保存。</p>}
        </>
      ) : (
        <>
          <div className="mode-grid fire-ai-modes" role="group" aria-label="AI 优化方式">
            {FIRE_AI_MODES.map(item => (
              <button key={item.value} type="button" aria-pressed={mode === item.value}
                className={cx('mode-card', mode === item.value && 'is-selected')}
                onClick={() => setMode(item.value)} disabled={running}>
                <span className="mode-name">{item.label}</span>
                <span className="mode-hint">{item.hint}</span>
              </button>
            ))}
          </div>
          <ThinkingToggle checked={thinking} disabled={running} onChange={setThinking} />
          {needsKey && (
            <div className="ai-key-setup">
              <label className="field-label" htmlFor="fire-ai-key">DeepSeek API Key</label>
              <SecretInput id="fire-ai-key" ref={keyRef} value={keyDraft} disabled={running}
                onChange={event => { setKeyDraft(event.target.value); setError('') }} />
              <div className="ai-key-actions">
                <span className="field-hint">优化成功后，密钥保存在本设备。</span>
                <a className="text-action" href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">获取密钥</a>
              </div>
            </div>
          )}
          <p className="field-hint" role="status">
            {running ? '正在读这张卡的草稿…' : '开始优化会把当前卡片发送给 DeepSeek。你可以先预览，再决定是否应用。'}
            {mode === 'research' && '模型无法联网，引用和文献请自行核实。'}
          </p>
          {error && <p className="field-error" role="alert">{error}</p>}
        </>
      )}
    </Sheet>
  )
}
