import { Sheet } from '../../components/Modal'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'
import { ThemeSettings, InstallSettings } from './AppearanceSettings'
import { Brand } from '../../components/Brand'
import { UpdateSettings } from './UpdateSettings'

interface SettingsSheetProps {
  open: boolean
  onClose: () => void
}

export function SettingsSheet({ open, onClose }: SettingsSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="设置"
      titleId="settings-title"
      panelClassName="settings-sheet"
      bodyClassName="settings-body"
    >
      <AiSettings open={open} />
      <ThemeSettings />
      <DataSettings open={open} />
      <InstallSettings />
      <UpdateSettings />
      <footer className="settings-about">
        <Brand />
        <p>
          无账号、无广告、无追踪。页面本身可在离线时打开；AI 润色需要网络和你的 DeepSeek
          Key。
        </p>
      </footer>
    </Sheet>
  )
}
