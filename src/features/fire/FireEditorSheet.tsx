import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button, IconButton } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { DeepSeekError, type TokenUsage } from '../../lib/deepseek'
import { useApp } from '../../lib/store'
import type { FireCard } from '../../lib/types'
import { cx, formatNumber, newId } from '../../lib/utils'
import {
  EMPTY_FIRE_DRAFT,
  FIRE_AI_MODES,
  runFireAi,
  type FireAiMode,
  type FireDraft,
} from './fireAi'
import { FIRE_THEMES } from './fireContent'

type AiState = 'idle' | 'running' | 'done' | 'error'

interface FireEditorSheetProps {
  open: boolean
  onClose: () => void
  onSave: (card: FireCard) => void
}

/**
 * 自己添一张火种卡：先写草稿，再决定要不要让 AI 过一遍。
 * AI 只改写表单里的字，不直接落库 —— 存不存、怎么存，还是由人按最后那一下。
 */
export function FireEditorSheet({ open, onClose, onSave }: FireEditorSheetProps) {
  const { data, dispatch } = useApp()
  const [draft, setDraft] = useState<FireDraft>({ ...EMPTY_FIRE_DRAFT })
  const [mode, setMode] = useState<FireAiMode>('polish')
  const [thinking, setThinking] = useState(false)
  const [aiState, setAiState] = useState<AiState>('idle')
  const [aiError, setAiError] = useState('')
  const [aiChange, setAiChange] = useState('')
  const [usage, setUsage] = useState<TokenUsage | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [error, setError] = useState('')
  const aiRequest = useRef<AbortController | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const keyRef = useRef<HTMLInputElement>(null)

  const apiKey = data.prefs.apiKey
  const hasKey = Boolean(apiKey)
  const running = aiState === 'running'
  const isMethod = draft.kind === 'method'

  // 关掉或重开时不留一个还在跑的请求。
  useEffect(() => () => aiRequest.current?.abort(), [])

  const stop = () => {
    aiRequest.current?.abort()
    aiRequest.current = null
    setAiState('idle')
  }

  const setField = (field: Exclude<keyof FireDraft, 'kind'>) => (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const value = event.target.value
    setDraft((current) => ({ ...current, [field]: value }))
    if (error) setError('')
  }

  const switchKind = (kind: FireDraft['kind']) => {
    if (kind === draft.kind) return
    setDraft((current) => ({ ...current, kind }))
    setAiState('idle')
    setAiError('')
    setAiChange('')
  }

  const hasContent = Boolean(
    draft.title.trim() || draft.summary.trim() || draft.practice.trim() ||
    draft.evidence.trim() || draft.body.trim() || draft.attribution.trim() ||
    draft.source.trim() || draft.note.trim(),
  )

  const runAi = async () => {
    if (running) {
      stop()
      return
    }
    if (!hasContent) {
      setAiError('先写两句，AI 才有东西可改。')
      return
    }
    const key = (hasKey ? apiKey : keyDraft).trim()
    if (!key) {
      setAiError('先贴一把 DeepSeek Key；不想用 AI 也可以直接收进火种。')
      keyRef.current?.focus()
      return
    }
    if (key !== apiKey) dispatch({ type: 'prefs/update', patch: { apiKey: key } })
    setAiError('')
    setAiChange('')
    setUsage(null)
    setAiState('running')
    const controller = new AbortController()
    aiRequest.current = controller
    try {
      const result = await runFireAi({ apiKey: key, mode, thinking, draft, signal: controller.signal })
      if (aiRequest.current !== controller) return
      setDraft((current) => ({ ...current, ...result.patch }))
      setAiChange(result.change)
      setUsage(result.usage)
      setAiState('done')
    } catch (failure) {
      if (aiRequest.current !== controller) return
      if (controller.signal.aborted) {
        setAiState('idle')
        return
      }
      setAiError(failure instanceof DeepSeekError ? failure.message : '这次没改成，再试一次。')
      setAiState('error')
    } finally {
      if (aiRequest.current === controller) aiRequest.current = null
    }
  }

  const save = () => {
    const now = Date.now()
    if (isMethod) {
      if (!draft.title.trim()) {
        setError('先给这个方法起个标题，一句话说清做什么。')
        titleRef.current?.focus()
        return
      }
      const card: FireCard = {
        id: newId(),
        kind: 'method',
        theme: draft.theme,
        title: draft.title.trim(),
        summary: draft.summary.trim(),
        practice: draft.practice.trim(),
        evidence: draft.evidence.trim(),
        citation: draft.citation.trim(),
        sourceUrl: draft.sourceUrl.trim() || undefined,
        sourceLabel: draft.sourceUrl.trim() ? '来源' : undefined,
        createdAt: now,
        updatedAt: now,
      }
      onSave(card)
      return
    }
    if (!draft.body.trim()) {
      setError('先把要留下的那句话写进去。')
      bodyRef.current?.focus()
      return
    }
    onSave({
      id: newId(),
      kind: 'quote',
      theme: draft.theme,
      body: draft.body.trim(),
      attribution: draft.attribution.trim(),
      source: draft.source.trim(),
      note: draft.note.trim() || undefined,
      sourceUrl: draft.sourceUrl.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    })
  }

  const aiHint = running
    ? thinking ? '正在多想几步…' : '正在读草稿…'
    : aiState === 'done'
      ? '已经填回上面的表单，看过再存。'
      : mode === 'research'
        ? '会梳理依据、尝试补文献；它不联网，引用仍需自己核实。'
        : '只顺写法，不新增内容和文献。'

  return (
    <Sheet
      open={open}
      onClose={() => {
        stop()
        onClose()
      }}
      title="添一张火种"
      subtitle="方法留得住，燃句记得住。先写草稿，再决定要不要让 AI 改。"
      titleId="fire-editor-title"
      panelClassName="fire-editor-sheet"
      initialFocusRef={isMethod ? titleRef : bodyRef}
      closeOnBackdrop={!running}
      footer={
        <div className="sheet-foot-split">
          <Button
            variant="ghost"
            icon={running ? 'close' : 'spark'}
            onClick={() => void runAi()}
            disabled={!running && !hasContent}
          >
            {running ? '停下' : 'AI 优化'}
          </Button>
          <div className="footer-button-group">
            <Button variant="ghost" onClick={onClose} disabled={running}>
              先不
            </Button>
            <Button variant="primary" icon="check" onClick={save} disabled={running}>
              收进火种
            </Button>
          </div>
        </div>
      }
    >
      <div className="form-field">
        <span className="field-label">这是哪一种</span>
        <div className="mode-grid fire-kind-grid" role="group" aria-label="卡片类型">
          <button
            type="button"
            aria-pressed={isMethod}
            className={cx('mode-card', isMethod && 'is-selected')}
            onClick={() => switchKind('method')}
            disabled={running}
          >
            <span className="mode-name">
              <Icon name="flask" size={14} /> 方法
            </span>
            <span className="mode-hint">有依据的做法</span>
          </button>
          <button
            type="button"
            aria-pressed={!isMethod}
            className={cx('mode-card', !isMethod && 'is-selected')}
            onClick={() => switchKind('quote')}
            disabled={running}
          >
            <span className="mode-name">
              <Icon name="quote" size={14} filled /> 燃句
            </span>
            <span className="mode-hint">值得记住的一句</span>
          </button>
        </div>
      </div>

      <div className="form-field">
        <span className="field-label">归到哪个主题</span>
        <div className="fire-theme-row" role="group" aria-label="主题">
          {FIRE_THEMES.map((theme) => (
            <button
              type="button"
              key={theme}
              className={cx('fire-theme-chip', draft.theme === theme && 'is-selected')}
              aria-pressed={draft.theme === theme}
              onClick={() => setDraft((current) => ({ ...current, theme }))}
              disabled={running}
            >
              {theme}
            </button>
          ))}
        </div>
      </div>

      {isMethod ? (
        <>
          <div className="form-field">
            <label className="field-label" htmlFor="fire-title">
              做什么
            </label>
            <input
              ref={titleRef}
              id="fire-title"
              className={cx('text-field', error && 'has-error')}
              value={draft.title}
              onChange={setField('title')}
              placeholder="例如：走开之前，写清做到哪儿了"
              maxLength={60}
            />
            {error ? <p className="field-error">{error}</p> : null}
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-summary">
              为什么有用
              <span className="field-optional">可选</span>
            </label>
            <textarea
              id="fire-summary"
              className="textarea-field"
              value={draft.summary}
              onChange={setField('summary')}
              placeholder="一两句，说清它在什么场景下帮上忙。"
              rows={2}
              maxLength={400}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-practice">
              现在就做
              <span className="field-optional">可选</span>
            </label>
            <textarea
              id="fire-practice"
              className="textarea-field"
              value={draft.practice}
              onChange={setField('practice')}
              placeholder="具体到动作，最好带时间、地点或触发条件。"
              rows={2}
              maxLength={400}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-evidence">
              研究依据
              <span className="field-optional">可选</span>
            </label>
            <textarea
              id="fire-evidence"
              className="textarea-field"
              value={draft.evidence}
              onChange={setField('evidence')}
              placeholder="这项做法凭什么成立？写下你查到的结论。没有就空着。"
              rows={3}
              maxLength={1200}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-citation">
              文献出处
              <span className="field-optional">可选</span>
            </label>
            <input
              id="fire-citation"
              className="text-field"
              value={draft.citation}
              onChange={setField('citation')}
              placeholder="作者、年份、期刊或书名"
              maxLength={400}
            />
            <input
              className="text-field"
              value={draft.sourceUrl}
              onChange={setField('sourceUrl')}
              placeholder="链接（可选），DOI 或出版方页面"
              inputMode="url"
              maxLength={500}
            />
          </div>
        </>
      ) : (
        <>
          <div className="form-field">
            <label className="field-label" htmlFor="fire-body">
              那一句话
            </label>
            <textarea
              ref={bodyRef}
              id="fire-body"
              className={cx('textarea-field fire-quote-field', error && 'has-error')}
              value={draft.body}
              onChange={setField('body')}
              placeholder="照原文抄下来，别改字。"
              rows={4}
              maxLength={800}
            />
            {error ? <p className="field-error">{error}</p> : null}
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-attribution">
              谁说的
              <span className="field-optional">可选</span>
            </label>
            <input
              id="fire-attribution"
              className="text-field"
              value={draft.attribution}
              onChange={setField('attribution')}
              placeholder="作者或出处，例如：孔子 ·《论语·子罕》"
              maxLength={80}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-source">
              出自哪里
              <span className="field-optional">可选</span>
            </label>
            <input
              id="fire-source"
              className="text-field"
              value={draft.source}
              onChange={setField('source')}
              placeholder="作品名、篇名或谈话场合"
              maxLength={160}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-note">
              白话一句
              <span className="field-optional">可选</span>
            </label>
            <textarea
              id="fire-note"
              className="textarea-field"
              value={draft.note}
              onChange={setField('note')}
              placeholder="这句话在说什么？跟眼下的事什么关系？"
              rows={2}
              maxLength={300}
            />
          </div>

          <div className="form-field">
            <label className="field-label" htmlFor="fire-quote-url">
              链接
              <span className="field-optional">可选</span>
            </label>
            <input
              id="fire-quote-url"
              className="text-field"
              value={draft.sourceUrl}
              onChange={setField('sourceUrl')}
              placeholder="能找到原文的页面"
              inputMode="url"
              maxLength={500}
            />
          </div>
        </>
      )}

      <section className="fire-ai-panel" aria-labelledby="fire-ai-title">
        <div className="fire-ai-head">
          <span className="fire-ai-mark" aria-hidden="true">
            <Icon name="spark" size={15} />
          </span>
          <div>
            <h3 id="fire-ai-title">让 AI 过一遍</h3>
            <p>只读这张卡的草稿；按下才发送，改完填回表单，不会替你保存。</p>
          </div>
        </div>

        <div className="mode-grid fire-ai-modes" role="group" aria-label="AI 优化方式">
          {FIRE_AI_MODES.map((item) => (
            <button
              type="button"
              key={item.value}
              aria-pressed={mode === item.value}
              className={cx('mode-card', mode === item.value && 'is-selected')}
              onClick={() => setMode(item.value)}
              disabled={running}
            >
              <span className="mode-name">{item.label}</span>
              <span className="mode-hint">{item.hint}</span>
            </button>
          ))}
          <label className={cx('think-toggle', thinking && 'is-on')}>
            <span className="think-toggle-copy">
              <span className="think-toggle-title">深思</span>
              <span className="think-toggle-hint">慢一点，想清楚</span>
            </span>
            <input
              type="checkbox"
              checked={thinking}
              onChange={(event) => setThinking(event.target.checked)}
              disabled={running}
            />
            <span className="switch" aria-hidden="true" />
          </label>
        </div>

        {!hasKey ? (
          <div className="fire-ai-key">
            <label className="field-label" htmlFor="fire-ai-key">
              接上你的 DeepSeek
            </label>
            <div className="secret-field">
              <input
                ref={keyRef}
                id="fire-ai-key"
                type={showKey ? 'text' : 'password'}
                value={keyDraft}
                onChange={(event) => {
                  setKeyDraft(event.target.value)
                  if (aiError) setAiError('')
                }}
                placeholder="sk-... 粘贴 API Key"
                autoComplete="off"
                spellCheck={false}
              />
              <IconButton
                label={showKey ? '隐藏密钥' : '显示密钥'}
                icon={showKey ? 'eyeOff' : 'eye'}
                onClick={() => setShowKey((value) => !value)}
              />
            </div>
            <p className="fire-ai-fine">
              密钥只留在本设备。
              <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">
                去 DeepSeek 获取
                <Icon name="external" size={11} />
              </a>
            </p>
          </div>
        ) : null}

        <p className="fire-ai-hint" role="status">
          {running ? (
            <span className="typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : null}
          {aiHint}
        </p>

        {aiChange ? (
          <p className="fire-ai-change">
            <Icon name="checkCircle" size={14} />
            <span>
              AI 改了：{aiChange}
              {usage ? <em> · {formatNumber(usage.totalTokens)} tokens</em> : null}
            </span>
          </p>
        ) : null}

        {aiError ? (
          <p className="fire-ai-error" role="alert">
            <Icon name="alert" size={15} />
            {aiError}
          </p>
        ) : null}
      </section>

      <p className="form-footnote">
        <Icon name="shield" size={14} />
        自己写的卡只存在这台设备；内置卡不会被改动，删掉的可以用「撤回」或「全部放回」找回来。
      </p>
    </Sheet>
  )
}
