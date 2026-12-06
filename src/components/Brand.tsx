import brandMarkUrl from '../assets/brand-mark.svg'

export function Brand() {
  return (
    <div className="brand">
      <img className="brand-mark" src={brandMarkUrl} alt="" draggable={false} />
      <span className="brand-name">拾焰</span>
    </div>
  )
}
