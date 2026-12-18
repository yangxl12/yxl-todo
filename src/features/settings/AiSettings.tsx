import { useEffect, useState } from 'react'
import { SecretInput } from '../../components/SecretInput'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { checkDeepSeekKey } from '../../lib/deepseek'
import { POLISH_MODEL } from '../../lib/models'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useApp } from '../../lib/store'
import { cx, maskKey } from '../../lib/utils'

type Notice = { tone: 'ok' | 'error'; text: string } | null

function firstSentence(text: string): string {
  const index = text.indexOf('。')
  return index >= 0 ? text.slice(0, index + 1) : text
}

export function AiSettings({ open }: { open: boolean }) {
  const { data, dispatch, flushSave } = useApp()
  const [keyEditing, setKeyEditing] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [apiNotice, setApiNotice] = useState<Notice>(null)
  const [verifying, setVerifying] = useState(false)
  const hasKey = Boolean(data.prefs.apiKey)
  const editingKey = keyEditing || !hasKey
  useEffect(() => {
    const reset = () => {
      setKeyEditing(false)
      setKeyDraft('')
      setApiNotice(null)
    }
    window.addEventListener('shiyan:data-changed', reset)
    return () => window.removeEventListener('shiyan:data-changed', reset)
  }, [])
  useEffect(() => {
    if (!open) return
    setKeyEditing(false)
    setKeyDraft('')
    setApiNotice(null)
  }, [open])

  const saveKey = async () => {
    const cleaned = keyDraft.trim()
    if (!cleaned) {
      setApiNotice({ tone: 'error', text: '先把 API Key 粘贴进来。' })
      return
    }
    const updated = dispatch({ type: 'prefs/update', patch: { apiKey: cleaned } })
    if (!updated || !(await flushSave())) {
      setApiNotice({ tone: 'error', text: '密钥改动还未写入本地库。' })
      return
    }
    setKeyEditing(false)
    setKeyDraft('')
    setApiNotice({ tone: 'ok', text: '密钥已保存在本机。' })
  }

  const removeKey = async () => {
    const updated = dispatch({ type: 'prefs/update', patch: { apiKey: '' } })
    if (!updated || !(await flushSave())) {
      setApiNotice({ tone: 'error', text: '密钥改动还未写入本地库。' })
      return
    }
    setKeyEditing(true)
    setKeyDraft('')
    setApiNotice({ tone: 'ok', text: '已从本机移除密钥。' })
  }

  const verify = async () => {
    if (!data.prefs.apiKey) {
      setApiNotice({ tone: 'error', text: '先保存密钥再验证。' })
      return
    }
    setVerifying(true)
    setApiNotice(null)
    try {
      const latencyMs = await checkDeepSeekKey(data.prefs.apiKey)
      setApiNotice({
        tone: 'ok',
        text: `${POLISH_MODEL.name} 连接正常 · ${latencyMs} 毫秒`,
      })
    } catch (error) {
      setApiNotice({
        tone: 'error',
        text: error instanceof Error ? firstSentence(error.message) : '没有连上 DeepSeek。',
      })
    } finally {
      setVerifying(false)
    }
  }

  return (
    <section className="settings-section" aria-labelledby="settings-ai-title">
      <div className="settings-section-head">
        <span className="settings-icon">
          <Icon name="spark" size={17} />
        </span>
        <h3 id="settings-ai-title">DeepSeek</h3>
        <span className={hasKey ? 'settings-status is-connected' : 'settings-status'}>
          <span className="status-dot" />
          {hasKey ? '已配置' : '未配置'}
        </span>
      </div>

      <p className="settings-description">
        仅在使用 AI 时向 {POLISH_MODEL.name} 发送相关内容。密钥保存在本机，不随备份导出。
      </p>

      {editingKey ? (
        <div className="key-form">
          <label className="field-label" htmlFor="api-key">
            DeepSeek API Key
          </label>
          <SecretInput id="api-key" value={keyDraft}
            onChange={event => {
              setKeyDraft(event.target.value)
              setApiNotice(null)
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && keyDraft.trim()) {
                event.preventDefault()
                void saveKey()
              }
            }} />
          <div className="key-form-actions">
            <a
              className="text-link"
              href="https://platform.deepseek.com/api_keys"
              target="_blank"
              rel="noreferrer"
            >
              获取密钥
              <Icon name="external" size={12} />
            </a>
            <div className="footer-button-group">
              {hasKey ? (
                <Button variant="ghost" size="small" onClick={() => setKeyEditing(false)}>
                  取消
                </Button>
              ) : null}
              <Button variant="primary" size="small" onClick={saveKey} disabled={!keyDraft.trim()}>
                保存密钥
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="connected-key">
          <span className="key-mask">
            <Icon name="key" size={14} />
            {maskKey(data.prefs.apiKey)}
          </span>
          <div className="connected-actions">
            <Button
              variant="ghost"
              size="small"
              icon={verifying ? 'refresh' : 'shield'}
              onClick={verify}
              disabled={verifying}
            >
              {verifying ? '验证中…' : '验证连接'}
            </Button>
            <button
              type="button"
              className="text-action"
              disabled={verifying}
              onClick={() => {
                setKeyEditing(true)
                setKeyDraft('')
                setApiNotice(null)
              }}
            >
              更换
            </button>
            <button
              type="button"
              className="text-action is-danger"
              disabled={verifying}
              onClick={() => setConfirmRemoval(true)}
            >
              移除
            </button>
          </div>
        </div>
      )}

      {apiNotice ? (
        <p className={cx('settings-notice', `notice-${apiNotice.tone}`)} role="status">
          <Icon name={apiNotice.tone === 'ok' ? 'checkCircle' : 'alert'} size={14} />
          {apiNotice.text}
        </p>
      ) : null}

      <ConfirmSheet open={confirmRemoval} title="移除本机密钥？" confirmLabel="移除密钥"
        onClose={() => setConfirmRemoval(false)} onConfirm={removeKey}
        description="历史对话会保留。下次使用 AI 功能时，需要重新填写 DeepSeek API Key。" />
    </section>
  )
}
