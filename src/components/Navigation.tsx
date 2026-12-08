import { Icon, type IconName } from './Icon'
import { TABS, type TabKey } from '../lib/useHashRoute'
import { Brand } from './Brand'

const TAB_ICONS: Record<TabKey, IconName> = {
  ideas: 'notes',
  goals: 'target',
  fire: 'spark',
}

interface NavigationProps {
  active: TabKey
  onNavigate: (tab: TabKey) => void
}

function Navigation({ active, onNavigate, className }: NavigationProps & { className: string }) {
  return (
    <nav className={className} aria-label="主导航">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={`nav-item nav-item-${tab.key}`}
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
  return <Navigation {...props} className="bottom-nav" />
}

export function SideRail({ dailyFragment, ...props }: NavigationProps & { dailyFragment: string }) {
  return (
    <aside className="side-rail">
      <Brand />
      <Navigation {...props} className="rail-nav" />
      <button type="button" className="rail-daily" onClick={() => props.onNavigate('fire')}>
        <span><Icon name="spark" size={15} /> 今日一焰</span>
        <span className="rail-daily-text">{dailyFragment}</span>
      </button>
      <p className="rail-foot">
        <Icon name="shield" size={16} />
        数据存储在本机
      </p>
    </aside>
  )
}
