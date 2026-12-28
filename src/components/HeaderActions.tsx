import type { ReactNode } from 'react'
import { isMac } from '../lib/utils'
import { IconButton } from './Button'
import { Icon } from './Icon'

interface HeaderActionsProps {
  dark: boolean
  onTheme: () => void
  onSearch: (trigger: HTMLElement) => void
  calendar?: ReactNode
  onSettings: () => void
  onSettingsIntent: () => void
  children: ReactNode
}

export function HeaderActions({
  dark, onTheme, onSearch, calendar, onSettings, onSettingsIntent, children,
}: HeaderActionsProps) {
  return (
    <div className="topbar-actions">
      <div className="search-shortcut">
        <button type="button" className="search-trigger" id="global-search-trigger"
          aria-label="全局搜索" title="全局搜索" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
          onClick={(event) => onSearch(event.currentTarget)}>
          <Icon name="search" size={20} />
          <span>搜索</span>
        </button>
        <kbd aria-hidden="true">{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
      </div>
      {calendar}
      <IconButton label={dark ? '切换到浅色主题' : '切换到深色主题'} icon={dark ? 'sun' : 'moon'}
        onClick={onTheme} size={20} />
      <IconButton label="打开设置" icon="settings" aria-haspopup="dialog" size={20}
        onPointerEnter={onSettingsIntent} onPointerDown={onSettingsIntent}
        onFocus={onSettingsIntent} onClick={onSettings} />
      {children}
    </div>
  )
}
