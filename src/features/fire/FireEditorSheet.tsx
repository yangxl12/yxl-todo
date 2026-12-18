import { useRef, useState, type ChangeEvent } from 'react'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import type { FireCard } from '../../lib/types'
import { newId } from '../../lib/utils'
import { FireAssistant } from './FireAssistant'
import { EMPTY_FIRE_DRAFT, type FireDraft } from './fireAi'
import { FIRE_THEMES } from './fireContent'

interface FireEditorSheetProps {
  open: boolean
  onClose: () => void
  onAfterClose: () => void
  onSave: (card: FireCard) => void
}

export function FireEditorSheet({ open, onClose, onAfterClose, onSave }: FireEditorSheetProps) {
  const [kind, setKind] = useState<FireDraft['kind']>('method')
  // Keep both drafts while switching types. Only the visible one is shared with AI.
  const [drafts, setDrafts] = useState<Record<FireDraft['kind'], FireDraft>>({
    method: EMPTY_FIRE_DRAFT,
    quote: { ...EMPTY_FIRE_DRAFT, kind: 'quote' },
  })
  const [assistant, setAssistant] = useState(false)
  const [invalidField, setInvalidField] = useState<'main' | 'url' | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const draft = drafts[kind]
  const isMethod = kind === 'method'
  const main = isMethod ? titleRef : bodyRef
  const hasContent = [draft.title, draft.summary, draft.practice, draft.evidence, draft.body,
    draft.attribution, draft.note, draft.source].some(text => text.trim())

  const update = (patch: Partial<FireDraft>) => {
    setDrafts(current => ({ ...current, [kind]: { ...current[kind], ...patch } }))
    setInvalidField(null)
  }
  const bind = (field: Exclude<keyof FireDraft, 'kind'>) => ({
    value: draft[field],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [field]: event.target.value }),
  })

  const save = () => {
    if (!(isMethod ? draft.title : draft.body).trim()) {
      setInvalidField('main')
      main.current?.focus()
      return
    }
    const sourceUrl = draft.sourceUrl.trim() || undefined
    if (sourceUrl && (!/^https?:\/\//i.test(sourceUrl) || !urlRef.current?.validity.valid)) {
      setInvalidField('url')
      if (detailsRef.current) detailsRef.current.open = true
      urlRef.current?.focus()
      return
    }
    const now = Date.now()
    const common = { id: newId(), theme: draft.theme, sourceUrl, createdAt: now, updatedAt: now }
    onSave(isMethod ? {
      ...common, kind: 'method', title: draft.title.trim(), summary: draft.summary.trim(),
      practice: draft.practice.trim(), evidence: draft.evidence.trim(), citation: draft.citation.trim(),
      sourceLabel: sourceUrl ? '来源' : undefined,
    } : {
      ...common, kind: 'quote', body: draft.body.trim(), attribution: draft.attribution.trim(),
      source: draft.source.trim(), note: draft.note.trim() || undefined,
    })
  }

  return (
    <Sheet open={open} onClose={onClose} onAfterClose={onAfterClose} title="添一张火种" titleId="fire-editor-title"
      panelClassName="fire-editor-sheet" bodyClassName="fire-editor-body" initialFocusRef={main}
      footer={
        <div className="sheet-foot-split">
          <Button variant="ghost" icon="spark" onClick={() => setAssistant(true)} disabled={!hasContent}>AI 优化</Button>
          <Button variant="primary" icon="check" onClick={save}>收进火种</Button>
        </div>
      }>
      <div className="fire-kind-grid" role="group" aria-label="卡片类型">
        {(['method', 'quote'] as const).map(value => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => {
            setKind(value)
            setInvalidField(null)
          }}>
            <Icon name={value === 'method' ? 'flask' : 'quote'} size={17} filled={value === 'quote'} />
            {value === 'method' ? '方法' : '燃句'}
          </button>
        ))}
      </div>
      <div className="fire-theme-row" role="group" aria-label="主题">
        {FIRE_THEMES.map(theme => (
          <button key={theme} type="button" aria-pressed={draft.theme === theme}
            onClick={() => update({ theme })}>{theme}</button>
        ))}
      </div>
      <div className="form-field">
        <label className="field-label" htmlFor="fire-main">{isMethod ? '做什么' : '那一句话'}</label>
        {isMethod ? (
          <input ref={titleRef} id="fire-main" className="text-field" {...bind('title')} required
            aria-invalid={invalidField === 'main'} placeholder="离开前写下下一步" maxLength={60} />
        ) : (
          <textarea ref={bodyRef} id="fire-main" className="textarea-field fire-quote-field" {...bind('body')} required
            aria-invalid={invalidField === 'main'} placeholder="写下想记住的原话" rows={4} maxLength={800} />
        )}
        {invalidField === 'main' && <p className="field-error" role="alert">{isMethod ? '给这个方法起个标题。' : '请写下要收藏的话。'}</p>}
      </div>
      {isMethod ? (
        <>
          <label className="form-field">
            <span className="field-label">为什么有用<span className="field-optional">选填</span></span>
            <textarea className="textarea-field" {...bind('summary')} placeholder="再开始时，更容易接上之前的思路" rows={2} maxLength={400} />
          </label>
          <label className="form-field">
            <span className="field-label">现在就做<span className="field-optional">选填</span></span>
            <textarea className="textarea-field" {...bind('practice')} placeholder="合上电脑前，写下明天第一件要做的事" rows={2} maxLength={400} />
          </label>
        </>
      ) : (
        <label className="form-field">
          <span className="field-label">谁说的<span className="field-optional">选填</span></span>
          <input className="text-field" {...bind('attribution')} placeholder="作者或说这句话的人" maxLength={80} />
        </label>
      )}
      <details className="fire-more" key={kind} ref={detailsRef}>
        <summary>{isMethod ? '研究依据与出处' : '出处与解读'}<Icon name="chevronDown" size={17} /></summary>
        {isMethod ? (
          <>
            <label className="form-field">
              <span className="field-label">研究依据</span>
              <textarea className="textarea-field" {...bind('evidence')} placeholder="写下你查到的研究结论" rows={3} maxLength={1200} />
            </label>
            <label className="form-field">
              <span className="field-label">文献出处</span>
              <input className="text-field" {...bind('citation')} placeholder="作者、年份、期刊或书名" maxLength={400} />
            </label>
          </>
        ) : (
          <>
            <label className="form-field">
              <span className="field-label">出自哪里</span>
              <input className="text-field" {...bind('source')} placeholder="作品名或谈话场合" maxLength={160} />
            </label>
            <label className="form-field">
              <span className="field-label">白话一句</span>
              <textarea className="textarea-field" {...bind('note')} placeholder="这句话对你有什么意义？" rows={2} maxLength={300} />
            </label>
          </>
        )}
        <label className="form-field">
          <span className="field-label">原文链接</span>
          <input ref={urlRef} className="text-field" {...bind('sourceUrl')} type="url" aria-invalid={invalidField === 'url'}
            placeholder="https://" maxLength={500} />
        </label>
        {invalidField === 'url' && <p className="field-error" role="alert">请输入以 https:// 或 http:// 开头的完整链接。</p>}
      </details>
      <FireAssistant open={assistant} onClose={() => setAssistant(false)} draft={draft} onApply={patch => {
        update(patch)
        if (detailsRef.current && (patch.sourceUrl || patch.note || patch.source || patch.evidence || patch.citation)) {
          detailsRef.current.open = true
        }
        setAssistant(false)
      }} />
    </Sheet>
  )
}
