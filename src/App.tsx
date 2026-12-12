import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AddButton } from './components/AddButton'
import { Brand } from './components/Brand'
import { IconButton } from './components/Button'
import { Icon } from './components/Icon'
import { BottomNav, DesktopNav } from './components/Navigation'
import { StorageNotice, StorageRecovery } from './components/StorageStatus'
import { ToastProvider, useToast } from './components/Toast'
import { useApp } from './lib/store'
import { takeUpdateReturn, UpdateProvider, useAppUpdate } from './lib/appUpdate'
import { TABS, useHashRoute, type TabKey } from './lib/useHashRoute'
import { useTheme } from './lib/useTheme'
import type { FireChatSource } from './lib/types'
import { CalendarDayProvider } from './lib/calendarDay'
import { Lens } from './components/Lens'
import { InstallProvider } from './lib/useInstallPrompt'
import { cx } from './lib/utils'
import { IdeasView } from './features/ideas/IdeasView'
import { useChat } from './features/chat/useChat'
import { SearchDialog } from './features/search/SearchDialog'
import type { SearchTarget } from './features/search/searchIndex'

const loadGoals = () => import('./features/goals/GoalsView')
const loadFire = () => import('./features/fire/FireView')
const GoalsView = lazy(loadGoals)
const FireView = lazy(loadFire)

function preloadTab(tab: TabKey) {
  if (tab === 'goals') void loadGoals().catch(() => {})
  if (tab === 'fire') void loadFire().catch(() => {})
}

const ChatView = lazy(() => import('./features/chat/ChatView'))
const loadIdeaDetail = () => import('./features/ideas/IdeaDetailView')
const IdeaDetailView = lazy(loadIdeaDetail)
const loadSettings = () => import('./features/settings/SettingsSheet')
const SettingsSheet = lazy(loadSettings)
function preloadSettings() {
  void loadSettings().catch(() => {})
}

function preloadIdeaDetail() {
  void loadIdeaDetail().catch(() => {})
}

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
  const {
    tab, ideaId, composing, item, chatId, chatHistory,
    navigate, openIdea, openItem, openComposer, closeIdea, openChat, openChatHistory, closeChat,
  } = useHashRoute()
  const resolvedDark = useTheme(data.prefs.theme, ready)
  // 刚从「检查更新」换过来，就把设置接着摊开，让人看见版本确实动了。
  const [settingsOpen, setSettingsOpen] = useState(() => takeUpdateReturn())
  const [settingsMounted, setSettingsMounted] = useState(settingsOpen)
  const [searchOpen, setSearchOpen] = useState(false)
  const [chatBackActions, setChatBackActions] = useState<HTMLDivElement | null>(null)
  const searchOrigin = useRef<HTMLElement | null>(null)
  const showSearch = useCallback((origin: Element | null) => {
    searchOrigin.current = origin instanceof HTMLElement && origin !== document.body
      ? origin
      : document.getElementById('global-search-trigger')
    setSearchOpen(true)
  }, [])
  useEffect(() => {
    if (!ready) return
    const openSearch = (event: KeyboardEvent) => {
      if (event.isComposing || event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)
        || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return
      event.preventDefault()
      showSearch(document.activeElement)
    }
    window.addEventListener('keydown', openSearch)
    return () => window.removeEventListener('keydown', openSearch)
  }, [ready, showSearch])
  // A thought page — saved or still being written — and the stream are two
  // views of the same tab, so opening one starts at the top and 完成 puts the
  // reader back where they left the list, including when the browser's own
  // back gesture does the closing. Neither swap animates: the list is already
  // standing on its old line when the page appears, not sliding toward it.
  const onThoughtPage = Boolean(ideaId || composing)
  const listScroll = useRef(0)
  const previousTab = useRef(tab)
  const page = useRef<HTMLDivElement>(null)
  // The dock stays mounted. The active editor supplies its action at commit,
  // so a pending lazy tab can never receive the previous tab's handler.
  const addToCollection = useRef<(() => void) | null>(null)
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
    if (changedTab && !onThoughtPage && !cameFromThoughtPage && page.current &&
      tab !== 'ai' && previousTab.current !== 'ai' && !item) {
      const from = TABS.findIndex(entry => entry.key === previousTab.current)
      const to = TABS.findIndex(entry => entry.key === tab)
      page.current.dataset.arrive = to > from ? 'right' : 'left'
    }
    previousTab.current = tab
    wasOnThoughtPage.current = onThoughtPage
    if (changedTab || onThoughtPage) jumpTo(0)
    else if (cameFromThoughtPage && tab === 'ideas') jumpTo(listScroll.current)
  }, [onThoughtPage, ideaId, composing, tab, item])

  const [dataEpoch, setDataEpoch] = useState(0)
  const { dismissToast, showToast } = useToast()
  const chat = useChat()
  const startChat = chat.start
  const openFireChat = useCallback((source: FireChatSource) => {
    const id = startChat('请深度解读这张火种卡。', source)
    if (id) openChat(id)
    else showToast('对话未能创建，请重试。', { tone: 'error' })
  }, [openChat, showToast, startChat])
  const showSettings = useCallback(() => {
    setSettingsMounted(true)
    setSettingsOpen(true)
  }, [])
  const onChatPage = tab === 'ai'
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

  const finishSearch = (target: SearchTarget | null) => {
    if (!target) {
      searchOrigin.current?.focus({ preventScroll: true })
      return
    }
    if (onThoughtPage) void flushSave()
    switch (target.kind) {
      case 'idea':
        if (tab === 'ideas' && !onThoughtPage) openFromList(target.id)
        else {
          if (tab !== 'ideas') listScroll.current = 0
          openIdea(target.id)
        }
        break
      case 'draft':
        if (tab === 'ideas' && !onThoughtPage) composeFromList()
        else {
          if (tab !== 'ideas') listScroll.current = 0
          openComposer()
        }
        break
      case 'goal':
        openItem('goals', target.id)
        break
      case 'task':
        openItem('goals', target.goalId, target.id)
        break
      case 'fire':
        openItem('fire', target.id)
        break
    }
  }

  if (!ready) return problem ? <StorageRecovery /> : <BootScreen />

  const collection = !onThoughtPage && !onChatPage ? TABS.find(entry => entry.key === tab) : null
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
        <div className={cx('app-column', onChatPage && 'app-column-chat')}>
          <header className="topbar">
            <div className="topbar-left" ref={onChatPage ? setChatBackActions : undefined}>
              {onChatPage ? (
                <IconButton label="返回" icon="arrowLeft" onClick={closeChat} />
              ) : onThoughtPage ? (
                <button type="button" className="topbar-back" onClick={backToIdeas}>
                  <Icon name="arrowLeft" size={16} />
                  <span>念头</span>
                </button>
              ) : (
                <Brand />
              )}
            </div>
            <DesktopNav active={onChatPage ? undefined : tab} onNavigate={navigate} onIntent={preloadTab} />
            <div className="topbar-actions">
              <Lens />
              <IconButton
                id="global-search-trigger"
                label="全局搜索"
                icon="search"
                aria-haspopup="dialog"
                aria-keyshortcuts="Control+K Meta+K"
                onClick={(event) => showSearch(event.currentTarget)}
              />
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
                onPointerEnter={preloadSettings}
                onPointerDown={preloadSettings}
                onFocus={preloadSettings}
                onClick={showSettings}
              />
              {onChatPage ? (
                !chatHistory && (
                  <div className="topbar-chat-actions" role="group" aria-label="对话操作">
                    <IconButton label="对话记录" icon="history" onClick={openChatHistory} />
                    <IconButton label="新对话" icon="plus" onClick={() => openChat()} />
                  </div>
                )
              ) : (
                <IconButton
                  label="打开 AI 对话"
                  className="ai-trigger"
                  icon="ai"
                  onClick={() => {
                    if (onThoughtPage) void flushSave()
                    openChat()
                  }}
                />
              )}
            </div>
          </header>

          <StorageNotice />

          <main className={cx('main-content', (onThoughtPage || onChatPage) && 'main-content-detail')} id="main-content" tabIndex={-1}>
            <Suspense fallback={null}>
              <div
                ref={page}
                className={cx('page-container', `page-${tab}`, onThoughtPage && 'page-idea-detail')}
                key={ideaId ? `idea-${ideaId}` : composing ? 'idea-new' : `${tab}-${dataEpoch}`}
              >
                {onThoughtPage ? (
                  <IdeaDetailView ideaId={ideaId} onBack={closeIdea} />
                ) : tab === 'ideas' ? (
                  <IdeasView
                    restoringScroll={wasOnThoughtPage.current && listScroll.current > 0}
                    onOpenIdea={openFromList}
                    onCompose={composeFromList}
                    onEditorIntent={preloadIdeaDetail}
                  />
                ) : null}
                {tab === 'goals' && <GoalsView addRef={addToCollection} item={item} />}
                {tab === 'fire' && <FireView addRef={addToCollection} item={item} onChat={openFireChat} />}
                {onChatPage && (
                  <ChatView
                    id={chatId}
                    historyOpen={Boolean(chatHistory)}
                    backActions={chatBackActions}
                    session={chat}
                    onSelect={openChat}
                    onOpenIdea={openIdea}
                    onSettings={showSettings}
                  />
                )}
              </div>
            </Suspense>
          </main>
        </div>
      </div>

      {collection && (
        <>
          <BottomNav active={collection.key} onNavigate={navigate} onIntent={preloadTab} />
          <AddButton
            label={`新增${collection.label}`}
            onClick={tab === 'ideas' ? composeFromList : () => addToCollection.current?.()}
            onIntent={tab === 'ideas' ? preloadIdeaDetail : undefined}
          />
        </>
      )}
      {settingsMounted ? (
        <Suspense fallback={null}>
          <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </Suspense>
      ) : null}
      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} onFinish={finishSearch} />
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
