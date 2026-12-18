import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { cx, scrollToTop } from '../lib/utils'

interface BackToTopProps {
  /** How far down the page has to be before the button is worth showing. */
  threshold?: number
}

export function BackToTop({ threshold = 620 }: BackToTopProps) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      setVisible(window.scrollY > threshold)
    }
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(measure)
    }

    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [threshold])

  return (
    <button
      type="button"
      className={cx('back-to-top', visible && 'is-visible')}
      onClick={scrollToTop}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      aria-label="回到顶部"
      title="回到顶部"
    >
      <Icon name="arrowUp" size={20} />
    </button>
  )
}
