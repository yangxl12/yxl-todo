import { Icon } from './Icon'

interface AddButtonProps {
  label: string
  onClick: () => void
}

export function AddButton({ label, onClick }: AddButtonProps) {
  return (
    <button type="button" className="floating-add" aria-label={label} title={label} onClick={onClick}>
      <Icon name="plus" size={20} />
      <span>{label}</span>
    </button>
  )
}
