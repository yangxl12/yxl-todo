import { Icon, type IconName } from './Icon'
import { TABS, type TabKey } from '../lib/useHashRoute'

const TAB_ICONS: Record<TabKey, IconName> = {
  ideas: 'notes',
  goals: 'target',
  fire: 'flame',
  archive: 'archive',
}

const bottomOrder: TabKey[] = ['ideas', 'archive', 'goals', 'fire']
const bottomTabs = [...TABS].sort((a, b) => bottomOrder.indexOf(a.key) - bottomOrder.indexOf(b.key))

interface NavigationProps {
  active?: TabKey
  onNavigate: (tab: TabKey) => void
  onIntent: (tab: TabKey) => void
}

function Navigation({ active, onNavigate, onIntent, className, tabs }: NavigationProps & {
  className: string
  tabs: typeof TABS
}) {
  return (
    <nav className={className} aria-label="主导航">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={`nav-item nav-item-${tab.key}`}
          onPointerEnter={() => onIntent(tab.key)}
          onFocus={() => onIntent(tab.key)}
          onClick={() => onNavigate(tab.key)}
          aria-current={active === tab.key ? 'page' : undefined}
        >
          <span className="nav-icon"><Icon name={TAB_ICONS[tab.key]} size={20} /></span>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  )
}

export function BottomNav(props: NavigationProps) {
  return <Navigation {...props} className="bottom-nav" tabs={bottomTabs} />
}

export function DesktopNav(props: NavigationProps) {
  return <Navigation {...props} className="desktop-nav" tabs={TABS} />
}
