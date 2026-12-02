import { Sheet } from '../../components/Modal'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'
import { ThemeSettings, InstallSettings } from './AppearanceSettings'
import type { MaterialPreference } from '../../lib/useTheme'
import { UpdateSettings } from './UpdateSettings'

interface SettingsSheetProps {
  open: boolean
  onClose: () => void
  material: MaterialPreference
}

export function SettingsSheet({ open, onClose, material }: SettingsSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="设置"
      subtitle="数据留在本机，选择也由你决定。"
      titleId="settings-title"
      panelClassName="settings-sheet"
      bodyClassName="settings-body"
    >
      <AiSettings open={open} />
      <ThemeSettings material={material} />
      <DataSettings open={open} />
      <InstallSettings />
      <UpdateSettings />
      <footer className="settings-about">
        <div className="about-brand">
          <span className="about-seal" aria-hidden="true">
            焰
          </span>
          <div>
            <p>拾焰 · 念行手记</p>
            <span>本地优先 · 无账号</span>
          </div>
        </div>
        <p>
          无账号、无广告、无追踪。页面本身可在离线时打开；AI 润色需要网络和你的 DeepSeek
          Key。
        </p>
        <span className="about-made">为个人使用而做。</span>
      </footer>
    </Sheet>
  )
}
