import { Sheet } from '../../components/Modal'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'
import { ThemeSettings, InstallSettings } from './AppearanceSettings'
import { UpdateSettings } from './UpdateSettings'

interface SettingsSheetProps {
  open: boolean
  configureAi: boolean
  onClose: () => void
}

export default function SettingsSheet({ open, onClose, configureAi }: SettingsSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="设置"
      titleId="settings-title"
      panelClassName="settings-sheet"
      bodyClassName="settings-body"
    >
      {configureAi && <AiSettings open={open} />}
      <ThemeSettings />
      {!configureAi && <AiSettings open={open} />}
      <DataSettings open={open} />
      <InstallSettings />
      <UpdateSettings />
    </Sheet>
  )
}
