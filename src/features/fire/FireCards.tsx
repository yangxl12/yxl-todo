import { memo, type ReactNode } from 'react'
import { Icon } from '../../components/Icon'
import { cx } from '../../lib/utils'
import type { FireItem, FireMethod, FireQuote } from './fireContent'
import { CardActions, type FireActions } from './FireActions'

function ScienceEvidence({ item }: { item: FireMethod }) {
  const hasEvidence = item.evidence.trim()
  const hasCitation = item.citation.trim() || item.sourceUrl
  if (!hasEvidence && !hasCitation) return null

  return (
    <div className="science-evidence">
      <p className="science-evidence-label">
        <Icon name="flask" size={13} />
        {item.steps ? '解读' : '研究依据'}
      </p>
      {hasEvidence ? <p>{item.evidence}</p> : null}
      {hasCitation ? (
        <p className="citation">
          {item.citation}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer">
              {item.sourceLabel ?? '来源'}
              <Icon name="external" size={11} />
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  )
}

function HeroCard({
  item,
  count,
  children,
  ...actions
}: FireActions & {
  item: FireItem
  count: ReactNode
  children: ReactNode
}) {
  const isMethod = item.kind === 'method'
  return (
    <article className={cx('hero-card', isMethod ? 'method-hero' : 'quote-hero')}>
      <header className="hero-meta">
        <span className="hero-kind">
          <span className="hero-kind-icon">
            <Icon name={isMethod ? 'flask' : 'quote'} size={16} filled={!isMethod} />
          </span>
          {isMethod ? '科学方法' : '燃句'}
        </span>
        <span className="hero-theme">{item.theme}</span>
      </header>
      <div className="hero-content">{children}</div>
      <footer className="deck-foot">
        <div className="hero-actions">
          <CardActions item={item} {...actions} featured />
        </div>
        {count}
      </footer>
    </article>
  )
}

export function MethodHero({ item, count, ...actions }: FireActions & {
  item: FireMethod
  count: ReactNode
}) {
  return (
    <HeroCard item={item} count={count} {...actions}>
      <h2 className="method-hero-title">{item.title}</h2>
      {item.summary.trim() ? <p className="method-hero-summary">{item.summary}</p> : null}
      {item.practice.trim() ? (
        <div className="method-hero-practice">
          <span className="practice-label">
            <Icon name="bulb" size={12} />
            {item.steps ? '试一试' : '现在就做'}
          </span>
          <p>{item.practice}</p>
        </div>
      ) : null}
      <ScienceEvidence item={item} />
    </HeroCard>
  )
}

function QuoteNote({ note, label = '白话' }: { note: string; label?: string }) {
  return (
    <p className="quote-note">
      <span className="quote-note-tag">{label}</span>
      <span className="quote-note-text">{note}</span>
    </p>
  )
}

export function QuoteHero({
  item,
  count,
  ...actions
}: FireActions & {
  item: FireQuote
  count: ReactNode
}) {
  const hasByline = Boolean(item.attribution.trim() || item.source.trim() || item.sourceUrl || item.translated)
  return (
    <HeroCard item={item} count={count} {...actions}>
      <svg className="quote-landscape" viewBox="0 0 270 80" aria-hidden="true">
        <circle cx="148" cy="34" r="27" fill="#ffb166" />
        <path fill="var(--ember-soft)" d="M119 31h54v1h-54Zm0 9h54v2h-54Zm0 8h54v2h-54Z" />
        <path d="M0 68c18 0 49-19 77-20 30-2 56 9 69 9 14 0 30-15 53-17 22-1 43 17 71 27Z" fill="#f6bb86" />
        <path d="M48 68c22-1 44-15 62-15 29 0 34 6 50 5 27-3 40-11 51-9 21 4 30 15 59 18Z" fill="#e58e5d" />
        <path d="M0 68c27-2 52-15 71-13 16 0 54 9 78 10l27 3Z" fill="#d77a51" />
        <path d="M85 20q4 0 7 4 1-6 8-7m-34 13q3-1 6 3 1-5 5-6m27 6q3 0 5 3 1-5 6-6" fill="none" stroke="var(--ember-text)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="m52 72 117-1-74 2Zm91 3h69l-48 2Z" fill="#eea571" />
      </svg>
      <blockquote className="quote-body">{item.body}</blockquote>
      {hasByline ? (
        <div className="quote-byline">
          {item.attribution.trim() ? <span className="quote-byline-author">{item.attribution}</span> : null}
          {item.source.trim() ? <cite>{item.source}</cite> : null}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="查看出处">
              <Icon name="external" size={13} />
            </a>
          ) : null}
          {item.translated ? <span>中文译文</span> : null}
        </div>
      ) : null}
      {item.note ? <QuoteNote note={item.note} label={item.excerpt ? '解读' : undefined} /> : null}
    </HeroCard>
  )
}

export const MethodCard = memo(function MethodCard({
  item,
  ...actions
}: FireActions & {
  item: FireMethod
}) {
  return (
    <article className="fire-card method-card" id={`fire-${item.id}`} tabIndex={-1}>
      <div className="fire-card-top">
        <span className="theme-tag">{item.theme}</span>
        <CardActions item={item} {...actions} />
      </div>
      <div className="fire-card-lead">
        <h3 className="fire-card-title">{item.title}</h3>
        {item.summary.trim() ? <p className="fire-card-summary">{item.summary}</p> : null}
      </div>
      {item.steps?.length ? (
        <div className="card-steps">
          <span className="practice-label">怎么做</span>
          <ol>
            {item.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
      ) : null}
      {item.practice.trim() ? (
        <div className="practice-box">
          <span className="practice-label">
            <Icon name="bulb" size={14} />
            {item.steps ? '试一试' : '现在就做'}
          </span>
          <p>{item.practice}</p>
        </div>
      ) : null}
      <ScienceEvidence item={item} />
    </article>
  )
})

export const QuoteCard = memo(function QuoteCard({
  item,
  ...actions
}: FireActions & {
  item: FireQuote
}) {
  const hasFooter = Boolean(item.attribution.trim() || item.source.trim() || item.sourceUrl || item.translated)
  return (
    <article className="fire-card quote-card" id={`fire-${item.id}`} tabIndex={-1}>
      <div className="fire-card-top">
        <span className="theme-tag">{item.theme}</span>
        <CardActions item={item} {...actions} />
      </div>
      {item.excerpt ? <h3 className="fire-card-title">{item.title}</h3> : null}
      <blockquote className="fire-quote">{item.body}</blockquote>
      {item.excerpt ? <QuoteNote note={item.excerpt} label="原文摘录" /> : null}
      {item.note ? <QuoteNote note={item.note} label={item.excerpt ? '解读' : undefined} /> : null}
      {item.practice ? <QuoteNote note={item.practice} label="试一试" /> : null}
      {hasFooter ? (
        <footer className="fire-quote-footer">
          {item.attribution.trim() ? <span className="quote-attribution">{item.attribution}</span> : null}
          {item.source.trim() ? <span className="quote-source">{item.source}</span> : null}
          {item.sourceUrl ? (
            <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label="查看出处">
              <Icon name="external" size={12} />
            </a>
          ) : null}
          {item.translated ? <span className="translation-mark">中文译文</span> : null}
        </footer>
      ) : null}
    </article>
  )
})
