import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useAppUpdate } from '../../lib/appUpdate'
import { formatTime } from '../../lib/date'

function stampDate(iso: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const sameYear = date.getFullYear() === new Date().getFullYear()
  const year = sameYear ? '' : `${date.getFullYear()}年`
  return `${year}${date.getMonth() + 1}月${date.getDate()}日 ${formatTime(date.getTime())}`
}

export function UpdateSettings() {
  const { build, phase, next, check } = useAppUpdate()
  const dev = import.meta.env.DEV
  // 单文件那份打开在 file:// 上，没有一个可以问的服务器。
  const portable = window.location.protocol === 'file:'
  const busy = phase === 'checking' || phase === 'applying'
  const stamp = stampDate(build.builtAt)
  const nextStamp = next ? stampDate(next.builtAt) : ''

  return (
    <section className="settings-section" aria-labelledby="settings-update-title">
      <div className="settings-section-head">
        <span className="settings-icon">
          <Icon name="refresh" size={17} />
        </span>
        <h3 id="settings-update-title">版本与更新</h3>
        <span className="settings-status tabular">{stamp || (portable ? '单文件' : build.id)}</span>
      </div>
      <p className="settings-description">
        {portable
          ? '当前为单文件版。更新前请导出备份，再下载新版文件。'
          : '联网时自动获取新版本，离线时使用本机缓存。'}
      </p>

      {dev ? (
        <p className="settings-notice">
          <Icon name="flask" size={14} />
          开发模式下暂不检查更新。
        </p>
      ) : portable ? null : (
        <div className="data-actions">
          <Button variant="secondary" icon="refresh" onClick={check} disabled={busy}>
            {phase === 'checking' ? '正在检查' : phase === 'applying' ? '正在更新' : '检查更新'}
          </Button>
        </div>
      )}

      {phase === 'latest' ? (
        <p className="settings-notice notice-ok" role="status">
          <Icon name="checkCircle" size={14} />
          已是最新版本（{build.id}）。
        </p>
      ) : null}

      {phase === 'applying' ? (
        <p className="settings-notice" role="status">
          <Icon name="refresh" size={14} />
          正在更新到 {nextStamp || next?.id}。
        </p>
      ) : null}

      {phase === 'offline' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          当前处于离线状态，请联网后重试。
        </p>
      ) : null}

      {phase === 'unsaved' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          还有改动未保存，请保存后再更新。
        </p>
      ) : null}

      {phase === 'failed' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          暂时无法检查更新，请稍后重试。
        </p>
      ) : null}
    </section>
  )
}
