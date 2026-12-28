import { useCalendarDay } from '../../lib/calendarDay'
import { useEffect, useState } from 'react'
import { Button, IconButton } from '../../components/Button'
import { ConfirmSheet } from '../../components/ConfirmSheet'
import { EmptyState } from '../../components/EmptyState'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Modal'
import { formatNoteTime } from '../../lib/date'
import { useApp } from '../../lib/store'
import {
  TRASH_KIND_LABEL,
  TRASH_LIMIT_BYTES,
  formatBytes,
  trashBytes,
  trashNote,
  trashTitle,
} from '../../lib/trash'
import type { TrashEntry } from '../../lib/types'
import { cx } from '../../lib/utils'

interface TrashSheetProps {
  open: boolean
  onClose: () => void
}

type Notice = { tone: 'ok' | 'error'; text: string } | null

export function TrashSheet({ open, onClose }: TrashSheetProps) {
  const today = useCalendarDay()
  const { data, dispatch, flushSave, restoreRecord } = useApp()
  const [removal, setRemoval] = useState<TrashEntry | 'all' | null>(null)
  const [limit, setLimit] = useState(30)
  const [notice, setNotice] = useState<Notice>(null)
  const entries = data.trash
  const used = trashBytes(entries)
  const removingAll = removal === 'all'
  const ratio = Math.min(1, used / TRASH_LIMIT_BYTES)
  const goalIds = new Set(data.goals.map((goal) => goal.id))

  // A step that was deleted together with its goal has nowhere to go back to.
  const canRestore = (entry: TrashEntry) =>
    entry.kind !== 'task' || Boolean(entry.task && goalIds.has(entry.task.goalId))

  // Feedback stays inside the sheet: a toast would sit underneath the dialog
  // while it is open, which is exactly when these presses happen.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 2800)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (open) {
      setNotice(null)
      setLimit(30)
    }
  }, [open])

  const restore = async (entry: TrashEntry) => {
    const status = await restoreRecord(entry.id)
    if (status === 'missing') return
    if (status === 'restored') {
      setNotice({ tone: 'ok', text: '已恢复' })
      return
    }
    const messages = {
      'parent-missing': '请先恢复原目标。',
      duplicate: '已有同一条记录，原条目仍在最近删除中。',
      busy: '正在保存，请稍后再试。',
      failed: '恢复还未写入本地库。请重试保存。',
    }
    setNotice({ tone: 'error', text: messages[status] })
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title="最近删除"
        subtitle={`最多保留 ${formatBytes(TRASH_LIMIT_BYTES)}，满后从最旧的记录开始清理。`}
        titleId="trash-title"
        panelClassName="trash-sheet"
        bodyClassName="trash-body"
        footer={
          entries.length ? (
            <div className="sheet-foot-split">
              <span className="trash-usage tabular">
                已用 {formatBytes(used)} / {formatBytes(TRASH_LIMIT_BYTES)}
              </span>
              <Button size="small" variant="danger" icon="trash" onClick={() => setRemoval('all')}>
                彻底删除全部
              </Button>
            </div>
          ) : (
            <span className="trash-usage tabular">已用 {formatBytes(used)}</span>
          )
        }
      >
        <div className="trash-meter" role="meter" aria-label="最近删除占用空间" aria-valuenow={used}
          aria-valuemin={0} aria-valuemax={TRASH_LIMIT_BYTES} aria-valuetext={formatBytes(used)}>
          <span style={{ transform: `scaleX(${ratio})` }} />
        </div>

        {notice ? (
          <p className={cx('trash-notice', `notice-${notice.tone}`)} role="status">
            <Icon name={notice.tone === 'ok' ? 'checkCircle' : 'alert'} size={14} />
            {notice.text}
          </p>
        ) : null}

        {entries.length ? (
          <>
            <ul className="trash-list">
              {entries.slice(0, limit).map((entry) => (
                <li className="trash-item" key={entry.id}>
                  <div className="trash-item-main">
                    <span className={cx('trash-kind', `trash-kind-${entry.kind}`)}>
                      {TRASH_KIND_LABEL[entry.kind]}
                    </span>
                    <p className="trash-text">{trashTitle(entry).slice(0, 200)}</p>
                    <p className="trash-meta tabular">
                      {formatNoteTime(entry.deletedAt, today)} 删除
                      {trashNote(entry) ? ` · ${trashNote(entry)}` : ''}
                      {canRestore(entry) ? '' : ' · 请先恢复原目标'}
                    </p>
                  </div>
                  <div className="trash-item-actions">
                    <button
                      type="button"
                      className="mini-action"
                      onClick={() => restore(entry)}
                      disabled={!canRestore(entry)}
                    >
                      恢复
                    </button>
                    <IconButton
                      label="彻底删除这一条"
                      icon="trash"
                      size={15}
                      subtle
                      onClick={() => setRemoval(entry)}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {limit < entries.length && (
              <Button variant="ghost" full onClick={() => setLimit(count => count + 30)}>查看更多记录</Button>
            )}
          </>
        ) : (
          <EmptyState
            icon="trash"
            title="暂无删除记录"
            body="删除的念头、目标和任务可以在这里恢复。"
            compact
          />
        )}
      </Sheet>

      <ConfirmSheet
        open={removal !== null}
        onClose={() => setRemoval(null)}
        onConfirm={async () => {
          if (!removal) return
          const changed = dispatch(removingAll ? { type: 'trash/clear' } : { type: 'trash/purge', entryId: removal.id })
          if (!changed || !(await flushSave())) {
            setNotice({ tone: 'error', text: '删除操作未能保存，请重试。' })
            return
          }
          setNotice({ tone: 'ok', text: removingAll ? '最近删除已清空' : '已彻底删除' })
        }}
        title={removingAll ? '清空最近删除？' : '彻底删除这条记录？'}
        confirmLabel="彻底删除"
        description={
          <div className="delete-preview">
            <p>{removingAll ? `共 ${entries.length} 条记录` : removal && trashTitle(removal).slice(0, 140)}</p>
            <small>彻底删除后无法恢复。</small>
          </div>
        }
      />
    </>
  )
}
