import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AddButton } from './components/AddButton'
import { BackToTop } from './components/BackToTop'
import { Brand } from './components/Brand'
import { IconButton } from './components/Button'
import { CollectionActionsTarget } from './components/CollectionActions'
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
import { HeaderActions } from './components/HeaderActions'
import { InstallProvider } from './lib/useInstallPrompt'
import { cx, jumpTo } from './lib/utils'
import { useBrowsePanel } from './features/archive/useBrowsePanel'
import { IdeaLibrary } from './features/ideas/IdeaLibrary'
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
    tab, ideaId, composing, item, chatId, chatIdeaId, chatHistory,
    navigate, openIdea, openItem, openComposer, closeIdea, openChat, openChatHistory, closeChat,
  } = useHashRoute()
  const resolvedDark = useTheme(data.prefs.theme, ready)
  // 刚从「检查更新」换过来，就把设置接着摊开，让人看见版本确实动了。
  const [settingsOpen, setSettingsOpen] = useState(() => takeUpdateReturn())
  const [configureAi, setConfigureAi] = useState(false)
  const [settingsMounted, setSettingsMounted] = useState(settingsOpen)
  const [searchOpen, setSearchOpen] = useState(false)
  const [collectionActions, setCollectionActions] = useState<HTMLDivElement | null>(null)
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
  const ideaCollection = tab === 'ideas' || tab === 'archive'
  const browse = useBrowsePanel(ideaCollection && !onThoughtPage ? tab : undefined)
  const listScroll = useRef(0)
  const previousTab = useRef(tab)
  // The dock stays mounted. The active editor supplies its action at commit,
  // so a pending lazy tab can never receive the previous tab's handler.
  const addToCollection = useRef<(() => void) | null>(null)
  const pendingGoal = useRef(false)
  const registerGoalEditor = useCallback((open: (() => void) | null) => {
    addToCollection.current = open
    if (open && pendingGoal.current) {
      pendingGoal.current = false
      open()
    }
  }, [])
  const addItem = () => {
    if (addToCollection.current) addToCollection.current()
    else if (tab === 'goals') pendingGoal.current = true
  }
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
    if (changedTab) pendingGoal.current = false
    const cameFromThoughtPage = wasOnThoughtPage.current
    previousTab.current = tab
    wasOnThoughtPage.current = onThoughtPage
    if (changedTab || onThoughtPage) jumpTo(0)
    else if (cameFromThoughtPage && ideaCollection) jumpTo(listScroll.current)
  }, [onThoughtPage, ideaId, composing, tab, ideaCollection])

  const [dataEpoch, setDataEpoch] = useState(0)
  const { dismissToast, showToast } = useToast()
  const chat = useChat()
  const startChat = chat.start
  const openFireChat = useCallback((source: FireChatSource) => {
    const id = startChat('请深度解读这张火种卡。', source)
    if (id) openChat(id)
    else showToast('对话未能创建，请重试。', { tone: 'error' })
  }, [openChat, showToast, startChat])
  const showSettings = useCallback((forAi = false) => {
    setConfigureAi(forAi)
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
        if (ideaCollection && !onThoughtPage) openFromList(target.id)
        else {
          if (!ideaCollection) listScroll.current = 0
          openIdea(target.id)
        }
        break
      case 'draft':
        if (ideaCollection && !onThoughtPage) composeFromList()
        else {
          if (!ideaCollection) listScroll.current = 0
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
                  <span>{tab === 'archive' ? '归档' : '念头'}</span>
                </button>
              ) : (
                <Brand />
              )}
            </div>
            <DesktopNav active={onChatPage ? undefined : tab} onNavigate={navigate} onIntent={preloadTab} />
            {collection && <div className="collection-actions" ref={setCollectionActions} />}
            <HeaderActions
              dark={resolvedDark}
              onTheme={() => dispatch({ type: 'prefs/update', patch: { theme: nextTheme } })}
              onSearch={showSearch}
              calendar={ideaCollection && !onThoughtPage && (
                <IconButton icon="calendar" label="日历和标签" id="idea-browse-trigger" size={20}
                  aria-expanded={browse.open} aria-controls={browse.open ? 'idea-browse' : undefined}
                  onClick={browse.toggle} />
              )}
              onSettings={() => showSettings()}
              onSettingsIntent={preloadSettings}
            >
              {onChatPage ? (
                !chatHistory && (
                  <div className="topbar-chat-actions" role="group" aria-label="对话操作">
                    <IconButton label="对话记录" icon="history" onClick={openChatHistory} />
                    <IconButton label="新对话" icon="plus" onClick={() => openChat()} />
                  </div>
                )
              ) : (
                <button type="button" aria-label="打开 AI 对话" title="打开 AI 对话" className="ai-trigger"
                  onClick={() => {
                    if (onThoughtPage) void flushSave()
                    openChat()
                  }}
                >
                  <Icon name="ai" size={19} />
                  <span>AI 对话</span>
                </button>
              )}
            </HeaderActions>
          </header>

          <StorageNotice />

          <main className={cx('main-content', (onThoughtPage || onChatPage) && 'main-content-detail')} id="main-content" tabIndex={-1}>
            <Suspense fallback={null}>
              <CollectionActionsTarget value={collectionActions}>
                <div
                  className={cx('page-container', `page-${tab}`, onThoughtPage && 'page-idea-detail')}
                  key={ideaId ? `idea-${ideaId}` : composing ? 'idea-new' : `${tab}-${dataEpoch}`}
                >
                  {collection && tab !== 'archive' && <h1 className="sr-only">{collection.label}</h1>}
                  {onThoughtPage ? (
                    <IdeaDetailView ideaId={ideaId} onBack={closeIdea} onChat={id => openChat(undefined, id)} />
                  ) : ideaCollection ? (
                    <IdeaLibrary
                      archive={tab === 'archive'}
                      browse={browse}
                      onShowIdeas={() => navigate('ideas')}
                      restoringScroll={wasOnThoughtPage.current && listScroll.current > 0}
                      onOpenIdea={openFromList}
                      onCompose={composeFromList}
                      onEditorIntent={preloadIdeaDetail}
                    />
                  ) : null}
                  {tab === 'goals' && <GoalsView addRef={registerGoalEditor} item={item} />}
                  {tab === 'fire' && <FireView addRef={addToCollection} item={item} onChat={openFireChat} />}
                  {onChatPage && (
                    <ChatView
                      id={chatId}
                      ideaId={chatIdeaId}
                      historyOpen={Boolean(chatHistory)}
                      backActions={chatBackActions}
                      session={chat}
                      onSelect={openChat}
                      onOpenIdea={openIdea}
                      onSettings={() => showSettings(true)}
                    />
                  )}
                </div>
              </CollectionActionsTarget>
            </Suspense>
          </main>
        </div>
      </div>

      {collection && (
        <>
          <BottomNav active={collection.key} onNavigate={navigate} onIntent={preloadTab} />
          <BackToTop />
          <AddButton
            label={`新增${ideaCollection ? '念头' : collection.label}`}
            onClick={ideaCollection ? composeFromList : addItem}
            onIntent={ideaCollection ? preloadIdeaDetail : undefined}
          />
        </>
      )}
      {settingsMounted ? (
        <Suspense fallback={null}>
          <SettingsSheet open={settingsOpen} configureAi={configureAi} onClose={() => setSettingsOpen(false)} />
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
