import { useState } from 'react'
import type { ThemeMode } from '../../lib/types'
import { useInstallPrompt } from '../../lib/useInstallPrompt'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useApp } from '../../lib/store'
import { cx } from '../../lib/utils'

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

export function ThemeSettings() {
  const { data, dispatch } = useApp()
  return (
    <section className="settings-section" aria-labelledby="settings-theme-title">
      <div className="settings-section-head">
        <span className="settings-icon">
          <Icon name={data.prefs.theme === 'dark' ? 'moon' : 'sun'} size={17} />
        </span>
        <h3 id="settings-theme-title">外观</h3>
      </div>
      <div className="theme-options" role="group" aria-label="主题">
        {THEME_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            data-theme-option={option.value}
            aria-pressed={data.prefs.theme === option.value}
            className={cx('theme-option', data.prefs.theme === option.value && 'is-selected')}
            onClick={() =>
              dispatch({ type: 'prefs/update', patch: { theme: option.value } })
            }
          >
            <span className="theme-option-preview" aria-hidden="true">
              <span className="theme-paper"><i /><i /><i /></span>
              <span className="theme-paper"><i /><i /><i /></span>
            </span>
            <span className="theme-option-label">
              {option.label}
              {data.prefs.theme === option.value && <Icon name="check" size={15} />}
            </span>
          </button>
        ))}
      </div>
      <label className="settings-toggle">
        显示目标卡片进度
        <input
          type="checkbox"
          role="switch"
          className="sr-only"
          checked={data.prefs.showGoalProgress}
          onChange={(event) =>
            dispatch({ type: 'prefs/update', patch: { showGoalProgress: event.target.checked } })
          }
        />
        <span className="switch" aria-hidden="true" />
      </label>
    </section>
  )
}

export function InstallSettings() {
  const install = useInstallPrompt()
  const [accepted, setAccepted] = useState(false)
  if (!install.canInstall && !install.installed && !install.iosHint && !accepted) return null
  return (
    <section className="settings-section" aria-labelledby="settings-install-title">
      <div className="settings-section-head">
        <span className="settings-icon">
          <Icon name="install" size={17} />
        </span>
        <h3 id="settings-install-title">安装拾焰</h3>
        {install.installed ? (
          <span className="settings-status is-connected">
            <Icon name="check" size={12} /> 已安装
          </span>
        ) : null}
      </div>
      {install.installed ? (
        <p className="settings-description">已安装到本机，可离线使用。</p>
      ) : install.canInstall ? (
        <div className="install-row">
          <p>添加到主屏幕，随时离线打开。</p>
          <Button variant="secondary" size="small" icon="install" onClick={async () => setAccepted(await install.install())}>
            安装
          </Button>
        </div>
      ) : install.iosHint ? (
        <p className="settings-description">
          在 Safari 中轻点「分享」，选择「添加到主屏幕」。
        </p>
      ) : null}
      {accepted && !install.installed ? <p className="settings-notice notice-ok" role="status">已开始安装拾焰。</p> : null}
    </section>
  )
}
