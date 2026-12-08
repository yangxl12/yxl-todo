import { Sheet } from '../../components/Modal'
import { AiSettings } from './AiSettings'
import { DataSettings } from './DataSettings'
import { ThemeSettings, InstallSettings } from './AppearanceSettings'
import { UpdateSettings } from './UpdateSettings'

interface SettingsSheetProps {
  open: boolean
  onClose: () => void
}

export default function SettingsSheet({ open, onClose }: SettingsSheetProps) {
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
    </Sheet>
  )
}
