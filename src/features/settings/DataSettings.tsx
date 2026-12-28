import { useEffect, useMemo, useRef, useState } from 'react'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { downloadBackup, parseBackup, type ImportedBackup } from '../../lib/backup'
import { loadArchivedCopy } from '../../lib/storage'
import { formatBytes, trashBytes } from '../../lib/trash'
import type { AppData } from '../../lib/types'
import { goalTaskCounts } from '../goals/taskUtils'
import { TrashSheet } from './TrashSheet'
import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { useApp } from '../../lib/store'
import { cx } from '../../lib/utils'

const IMPORT_GROUPS = {
  ideas: '念头', goals: '目标', tasks: '任务', favorites: '收藏', trash: '最近删除',
  fireCards: '火种卡', fireHidden: '火种移走记录', chats: 'AI 对话', preferences: '偏好设置',
}

type Notice = { tone: 'ok' | 'error'; text: string } | null

export function DataSettings({ open }: { open: boolean }) {
  const { data, replaceData } = useApp()
  const [dataNotice, setDataNotice] = useState<Notice>(null)
  const [pendingImport, setPendingImport] = useState<ImportedBackup | null>(null)
  const [imported, setImported] = useState(false)
  const [archived, setArchived] = useState<AppData | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const importRequest = useRef(0)
  const review = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (pendingImport) review.current?.focus()
  }, [pendingImport])
  const stats = useMemo(() => goalTaskCounts(data.goals), [data.goals])
  const trashTotal = useMemo(() => data.trash.length
    ? `${data.trash.length} 条 · ${formatBytes(trashBytes(data.trash))}`
    : '空', [data.trash])

  useEffect(() => {
    if (!open) return
    let active = true
    setDataNotice(null)
    setPendingImport(null)
    setImported(false)
    setClearOpen(false)
    setTrashOpen(false)
    void loadArchivedCopy().then((data) => { if (active) setArchived(data) })
    return () => {
      active = false
      importRequest.current++
    }
  }, [open])

  const exportData = () => {
    downloadBackup(data)
    setDataNotice({ tone: 'ok', text: '备份已导出。API Key 不会写进备份文件。' })
  }

  const chooseFile = () => {
    setDataNotice(null)
    fileRef.current?.click()
  }

  const readImport = async (file: File) => {
    const request = ++importRequest.current
    try {
      const text = await file.text()
      const backup = parseBackup(text)
      if (request === importRequest.current) {
        setImported(false)
        setPendingImport(backup)
      }
    } catch (error) {
      if (request !== importRequest.current) return
      setPendingImport(null)
      setDataNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : '这份备份无法读取。',
      })
    } finally {
      if (request === importRequest.current && fileRef.current) fileRef.current.value = ''
    }
  }

  const applyImport = async () => {
    if (!pendingImport || replacing || imported) return
    setReplacing(true)
    const saved = await replaceData(pendingImport.data)
    setReplacing(false)
    if (saved) {
      setDataNotice({
        tone: 'ok',
        text: `已导入 ${pendingImport.data.ideas.length} 则念头、${pendingImport.data.goals.length} 个目标。`,
      })
      // Keep the summary in place. A second tap must not hit the next settings row.
      setImported(true)
    } else {
      setDataNotice({ tone: 'error', text: '导入未完成，当前数据已保留。' })
    }
  }

  const clearEverything = async () => {
    if (replacing) return false
    setReplacing(true)
    const saved = await replaceData(null)
    setReplacing(false)
    if (!saved) {
      setDataNotice({ tone: 'error', text: '清除未完成，当前数据已保留。' })
      return false
    }
    setPendingImport(null)
    setArchived(null)
    setDataNotice({ tone: 'ok', text: '所有本地数据与密钥已清除。' })
    return true
  }

  return (
    <>
      <section className="settings-section" aria-labelledby="settings-data-title">
        <div className="settings-section-head">
          <span className="settings-icon">
            <Icon name="lock" size={17} />
          </span>
          <h3 id="settings-data-title">本地数据</h3>
        </div>
        <dl className="data-counts tabular">
          <div><dt>念头</dt><dd>{data.ideas.length}</dd></div>
          <div><dt>目标</dt><dd>{data.goals.length}</dd></div>
          <div><dt>任务</dt><dd>{stats.total}</dd></div>
          <div><dt>自添火种</dt><dd>{data.fireCards.length}</dd></div>
          <div><dt>对话</dt><dd>{data.chats.length}</dd></div>
        </dl>
        <p className="settings-description">数据仅存本机。换机或清理浏览器前请先备份。</p>

        <div className="data-actions backup-actions">
          <Button variant="secondary" icon="download" onClick={exportData}>
            导出备份
          </Button>
          <Button variant="secondary" icon="upload" onClick={chooseFile} disabled={replacing}>
            导入备份
          </Button>
          {archived ? (
            <Button variant="ghost" icon="download" onClick={() => downloadBackup(archived, '-recovery')}>
              导出另一份旧副本
            </Button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="选择备份文件"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void readImport(file)
            }}
          />
        </div>

        {pendingImport ? (
          <div className="import-review" ref={review} role="group" aria-label="核对备份" tabIndex={-1}>
            <div className="import-review-head">
              <Icon name="upload" size={16} />
              <p>{imported ? '备份已导入' : '请核对备份内容'}</p>
            </div>
            <p className="import-counts tabular">
              <span>{pendingImport.data.ideas.length} 则念头</span> · <span>{pendingImport.data.goals.length} 个目标</span> ·{' '}
              <span>{goalTaskCounts(pendingImport.data.goals).total} 个任务</span> · <span>{pendingImport.data.favorites.length} 条收藏</span> ·{' '}
              <span>{pendingImport.data.fireCards.length} 张自添火种</span> · <span>{pendingImport.data.chats.length} 段 AI 对话</span> ·{' '}
              <span>{pendingImport.data.trash.length} 条最近删除</span>
            </p>
            <p className="import-warning">
              {imported ? '数据和偏好设置已更新。本机 API Key 已保留。' : '导入会覆盖当前数据和偏好设置。本机 API Key 会保留。'}
            </p>
            {Object.entries(pendingImport.changes).map(([group, counts]) => (
              <p className="import-warning" key={group}>
                {IMPORT_GROUPS[group as keyof typeof IMPORT_GROUPS]}
                  {counts.repaired ? ` · 修复 ${counts.repaired} 处` : ''}
                {counts.dropped ? ` · 跳过 ${counts.dropped} 条` : ''}
              </p>
            ))}
            <div className="import-actions">
              <Button variant="ghost" size="small" disabled={replacing} onClick={() => setPendingImport(null)}>
                {imported ? '收起' : '取消'}
              </Button>
              <Button variant="primary" size="small" onClick={applyImport} disabled={replacing || imported}>
                {imported ? '已导入' : replacing ? '正在导入…' : '替换为这份备份'}
              </Button>
            </div>
          </div>
        ) : null}

        {dataNotice ? (
          <p className={cx('settings-notice', `notice-${dataNotice.tone}`)} role="status">
            <Icon name={dataNotice.tone === 'ok' ? 'checkCircle' : 'alert'} size={14} />
            {dataNotice.text}
          </p>
        ) : null}

        <button type="button" className="trash-link" aria-label={`查看最近删除 ${trashTotal}`}
          aria-haspopup="dialog" onClick={() => setTrashOpen(true)}>
          <Icon name="trash" size={17} />
          <span>最近删除</span>
          <span className="trash-total tabular">{trashTotal}</span>
          <Icon name="chevronRight" size={17} />
        </button>
        <button type="button" className="danger-link" onClick={() => setClearOpen(true)} disabled={replacing}>
          清除所有本地数据
        </button>
      </section>

      <ConfirmSheet
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={clearEverything}
        title="要清空全部数据吗？"
        confirmLabel="清空全部数据"
        description={
          <div className="delete-preview">
            <p>念头、目标、任务、火种和 AI 对话都会从这台设备移除。</p>
            <small>
              本机的 DeepSeek API Key 也会一并清除。这个操作无法撤回，建议先导出备份。
            </small>
            {dataNotice?.tone === 'error' ? <p className="field-error" role="alert">{dataNotice.text}</p> : null}
          </div>
        }
      />

      <TrashSheet open={trashOpen} onClose={() => setTrashOpen(false)} />
    </>
  )
}
