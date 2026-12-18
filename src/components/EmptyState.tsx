import type { ReactNode } from 'react'

import flight from '../assets/flight.svg'
import summit from '../assets/summit.svg'
import { Lakeside } from './Lakeside'
import { Icon, type IconName } from './Icon'

interface EmptyStateProps {
  icon: IconName
  title: string
  body: string
  children?: ReactNode
  compact?: boolean
}

export function EmptyState({ icon, title, body, children, compact }: EmptyStateProps) {
  const artwork = !compact && (icon === 'notes' ? flight : icon === 'target' ? summit : null)
  return (
    <div className={compact ? 'empty-state empty-state-compact' : 'empty-state'}>
      {artwork ? (
        <>
          <Lakeside />
          <img className="empty-art" src={artwork} alt="" draggable={false} />
        </>
      ) : (
        <span className="empty-mark" aria-hidden="true">
          <Icon name={icon} size={24} />
        </span>
      )}
      <div>
        <h2 className="empty-title">{title}</h2>
        <p className="empty-body">{body}</p>
        {children ? <div className="empty-actions">{children}</div> : null}
      </div>
    </div>
  )
}
