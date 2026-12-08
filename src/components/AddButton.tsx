import { Icon } from './Icon'

interface AddButtonProps {
  label: string
  onClick: () => void
  onIntent?: () => void
}

export function AddButton({ label, onClick, onIntent }: AddButtonProps) {
  return (
    <button type="button" className="floating-add" aria-label={label} title={label} onClick={onClick}
      onPointerEnter={onIntent} onFocus={onIntent}>
      <Icon name="plus" size={20} />
      <span>{label}</span>
    </button>
  )
}
