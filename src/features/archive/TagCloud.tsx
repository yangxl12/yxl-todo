import { useState } from 'react'
import { Icon } from '../../components/Icon'

export interface TagCloudProps {
  tags: [string, number][]
  selected?: string
  onTag: (tag: string) => void
}

export function TagCloud({ tags, selected, onTag }: TagCloudProps) {
  return (
    <div className="archive-tags" role="group" aria-label="念头标签">
      {tags.map(([tag, count]) => (
        <button key={tag} type="button" className="tag-chip" aria-pressed={selected === tag}
          aria-label={`${tag}，${count} 则念头`} onClick={() => onTag(tag)}>
          <span aria-hidden="true">#</span>
          <span>{tag}</span>
          <span className="tabular">{count}</span>
        </button>
      ))}
    </div>
  )
}

const TAG_LIMIT = 9

export function TagPanel({ tags, selected, onTag }: TagCloudProps) {
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? tags : tags.slice(0, TAG_LIMIT)
  const active = selected && tags.find(([tag]) => tag === selected)
  if (active && !visible.includes(active)) visible[TAG_LIMIT - 1] = active

  return (
    <section className="browse-card">
      <div className="browse-heading">
        <h2><Icon name="tag" size={18} />标签</h2>
        {tags.length > TAG_LIMIT && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? '收起' : '全部'}
          </button>
        )}
      </div>
      <TagCloud tags={visible} selected={selected} onTag={onTag} />
    </section>
  )
}
