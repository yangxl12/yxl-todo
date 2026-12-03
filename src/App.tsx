import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Brand } from './components/Brand'
import { IconButton } from './components/Button'
import { Icon } from './components/Icon'
import { BottomNav, SideRail } from './components/Navigation'
import { StorageNotice, StorageRecovery } from './components/StorageStatus'
import { ToastProvider, useToast } from './components/Toast'
import { useApp } from './lib/store'
import { takeUpdateReturn, UpdateProvider, useAppUpdate } from './lib/appUpdate'
import { useHashRoute } from './lib/useHashRoute'
import { useTheme } from './lib/useTheme'
import { CalendarDayProvider, useCalendarDay } from './lib/calendarDay'
import { daysSinceEpoch, formatFullDate, toDateKey } from './lib/date'
import { InstallProvider } from './lib/useInstallPrompt'
import { cx, isMac } from './lib/utils'
import { IdeaDetailView } from './features/ideas/IdeaDetailView'
import { IdeasView } from './features/ideas/IdeasView'
import { GoalsView } from './features/goals/GoalsView'
import { FIRE_ITEMS, getDailyFireIndex } from './features/fire/fireContent'
import { FireView } from './features/fire/FireView'
import { SettingsSheet } from './features/settings/SettingsSheet'

/**
 * A page swap lands on its line before the first frame. The stylesheet scrolls
 * smoothly for taps and carets; a restore that inherited it would slide the
 * list down from the top in plain sight, so it is lifted for this one call.
 */
function jumpTo(top: number) {
  const root = document.documentElement
  const previous = root.style.scrollBehavior
  root.style.scrollBehavior = 'auto'
  window.scrollTo({ top, behavior: 'instant' })
  root.style.scrollBehavior = previous
}

function BootScreen() {
  return (
    <div className="boot-screen" aria-label="拾焰正在打开">
      <Brand />
    </div>
  )
}

function AppContent() {
  const { data, dispatch, ready, problem, flushSave } = useApp()
  const today = useCalendarDay()
  const { tab, ideaId, composing, navigate, openIdea, openComposer, closeIdea } = useHashRoute()
  const resolvedDark = useTheme(data.prefs.theme, ready)
  // 刚从「检查更新」换过来，就把设置接着摊开，让人看见版本确实动了。
  const [settingsOpen, setSettingsOpen] = useState(() => takeUpdateReturn())
  // A thought page — saved or still being written — and the stream are two
  // views of the same tab, so opening one starts at the top and 完成 puts the
  // reader back where they left the list, including when the browser's own
  // back gesture does the closing. Neither swap animates: the list is already
  // standing on its old line when the page appears, not sliding toward it.
  const onThoughtPage = Boolean(ideaId || composing)
  const listScroll = useRef(0)
  const previousTab = useRef(tab)
  const wasOnThoughtPage = useRef(false)
  const openFromList = useCallback(
    (id: string) => {
      listScroll.current = window.scrollY
      openIdea(id)
    },
    [openIdea],
  )
  const composeFromList = useCallback(() => {
    listScroll.current = window.scrollY
    openComposer()
  }, [openComposer])
  useLayoutEffect(() => {
    const changedTab = previousTab.current !== tab
    const cameFromThoughtPage = wasOnThoughtPage.current
    previousTab.current = tab
    wasOnThoughtPage.current = onThoughtPage
    if (changedTab || onThoughtPage) jumpTo(0)
    else if (cameFromThoughtPage && tab === 'ideas') jumpTo(listScroll.current)
  }, [onThoughtPage, tab])

  const [dataEpoch, setDataEpoch] = useState(0)
  const { dismissToast } = useToast()
  useEffect(() => {
    const reset = () => {
      dismissToast()
      setDataEpoch((epoch) => epoch + 1)
    }
    window.addEventListener('shiyan:data-changed', reset)
    return () => window.removeEventListener('shiyan:data-changed', reset)
  }, [dismissToast])

  // The thought page's way out lives in the header now, so the header owns
  // the flush-before-leave that the page used to do itself.
  const backToIdeas = useCallback(() => {
    void flushSave()
    closeIdea()
  }, [flushSave, closeIdea])

  if (!ready) return problem ? <StorageRecovery /> : <BootScreen />

  const daily = FIRE_ITEMS[getDailyFireIndex(daysSinceEpoch(today))]
  const nextTheme = resolvedDark ? 'light' : 'dark'

  return (
    <>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>
        跳到主要内容
      </a>

      <div className="app-frame">
        <SideRail
          active={tab}
          onNavigate={navigate}
          dailyFragment={daily.kind === 'quote' ? daily.body : daily.title}
        />
        <div className="app-column">
          <header className="topbar">
            <div className="topbar-left">
              {onThoughtPage ? (
                <button type="button" className="topbar-back" onClick={backToIdeas}>
                  <Icon name="arrowLeft" size={15} />
                  <span>念头</span>
                </button>
              ) : (
                <>
                  <div className="topbar-mobile-brand">
                    <Brand />
                  </div>
                  <time className="topbar-date" dateTime={toDateKey(today)}>
                    <Icon name="calendar" size={16} />
                    {formatFullDate(today)}
                  </time>
                </>
              )}
            </div>
            <div className="topbar-actions">
              {onThoughtPage ? (
                <span className="topbar-shortcut" aria-hidden="true">
                  {isMac() ? '⌘ ↵' : 'Ctrl ↵'} 完成
                </span>
              ) : null}
              <IconButton
                label={resolvedDark ? '切换到浅色主题' : '切换到深色主题'}
                icon={resolvedDark ? 'sun' : 'moon'}
                onClick={() =>
                  dispatch({ type: 'prefs/update', patch: { theme: nextTheme } })
                }
              />
              <IconButton
                label="打开设置"
                icon="settings"
                onClick={() => setSettingsOpen(true)}
              />
            </div>
          </header>

          <StorageNotice />

          <main className={cx('main-content', onThoughtPage && 'main-content-detail')} id="main-content" tabIndex={-1}>
            <div
              className={cx('page-container', `page-${tab}`, onThoughtPage && 'page-idea-detail')}
              key={ideaId ? `idea-${ideaId}` : composing ? 'idea-new' : `${tab}-${dataEpoch}`}
            >
              {tab === 'ideas' ? (
                ideaId || composing
                  ? <IdeaDetailView ideaId={ideaId} onBack={closeIdea} />
                  : <IdeasView onOpenIdea={openFromList} onCompose={composeFromList} />
              ) : null}
              {tab === 'goals' ? <GoalsView /> : null}
              {tab === 'fire' ? <FireView /> : null}
            </div>
          </main>
        </div>
      </div>

      {onThoughtPage ? null : <BottomNav active={tab} onNavigate={navigate} />}
      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}

function AppWithNotices() {
  const { ready } = useApp()
  const { needRefresh, applyReady } = useAppUpdate()
  const banner = ready && needRefresh ? (
    <div className="update-banner" role="status">
      <span>新版本的拾焰已经备好。</span>
      <button type="button" onClick={applyReady}>更新</button>
    </div>
  ) : null

  return (
    <ToastProvider banner={banner}>
      <AppContent />
    </ToastProvider>
  )
}

export default function App() {
  return (
    <InstallProvider>
      <CalendarDayProvider>
        <UpdateProvider>
          <AppWithNotices />
        </UpdateProvider>
      </CalendarDayProvider>
    </InstallProvider>
  )
}
