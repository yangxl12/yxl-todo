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
        <h3 id="settings-update-title">手上的这份</h3>
        <span className="settings-status">{stamp || (portable ? '单文件' : build.id)}</span>
      </div>
      <p className="settings-description">
        {portable
          ? '这是导出成单文件的那一份，不联网取新版本；换新版时重新导出一份即可。'
          : '页面每次都先问一次网络，再决定用哪一份；断网时才用存下来的那份。所以推送并部署完之后，点一下这里就能看到新的。'}
      </p>

      {dev ? (
        <p className="settings-notice">
          <Icon name="flask" size={14} />
          本地开发时不比较版本，构建出来的站点才有得比。
        </p>
      ) : portable ? null : (
        <div className="data-actions">
          <Button variant="secondary" icon="refresh" onClick={check} disabled={busy}>
            {phase === 'checking' ? '正在检查' : phase === 'applying' ? '正在换新' : '检查更新'}
          </Button>
        </div>
      )}

      {phase === 'latest' ? (
        <p className="settings-notice notice-ok" role="status">
          <Icon name="checkCircle" size={14} />
          已经是最新的这一份（{build.id}）。
        </p>
      ) : null}

      {phase === 'applying' ? (
        <p className="settings-notice" role="status">
          <Icon name="refresh" size={14} />
          找到 {nextStamp || next?.id} 的新版本，正在换过去。
        </p>
      ) : null}

      {phase === 'offline' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          现在没有联网，等有网了再点。
        </p>
      ) : null}

      {phase === 'unsaved' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          手上的改动还没落进本机，先别换版本。
        </p>
      ) : null}

      {phase === 'failed' ? (
        <p className="settings-notice notice-error" role="status">
          <Icon name="alert" size={14} />
          没能问到服务器，过一会儿再点一次。
        </p>
      ) : null}
    </section>
  )
}
