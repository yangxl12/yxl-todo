import { useEffect, useId, useRef, useState } from 'react'

// The normal of a rounded rectangle points towards the nearest edge.
// Red and green store the horizontal and vertical offsets, neutral in the centre.
function edgeMap(width: number, height: number, radius: number) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 480 / width, 320 / height)
  const w = canvas.width = Math.ceil(width * scale)
  const h = canvas.height = Math.ceil(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const pixels = ctx.createImageData(w, h)
  const r = Math.min(radius * scale, w / 2, h / 2)
  const bevel = Math.min(r, 14 * scale)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x + 0.5 - w / 2
      const v = y + 0.5 - h / 2
      const dx = Math.max(0, Math.abs(u) - w / 2 + r)
      const dy = Math.max(0, Math.abs(v) - h / 2 + r)
      const length = Math.sqrt(dx * dx + dy * dy)
      const t = Math.min(1, Math.max(0, (length - r + bevel) / bevel))
      const bend = length ? 125 * t * t / length : 0
      const i = 4 * (y * w + x)
      pixels.data[i] = 128 - Math.sign(u) * dx * bend
      pixels.data[i + 1] = 128 - Math.sign(v) * dy * bend
      pixels.data[i + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}

// Only the decorative layer refracts. Text and hit targets remain undistorted.
export function Lens() {
  const id = useId()
  const layer = useRef<HTMLSpanElement>(null)
  const [map, setMap] = useState<{ url: string; width: number; height: number }>()
  useEffect(() => {
    const node = layer.current
    // WebKit and Gecko accept url() in CSS.supports but discard the entire
    // backdrop chain when painting it. Keep the CSS blur on those engines.
    if (!node || !window.ResizeObserver || !navigator.userAgent.includes('Chrome/')) return
    if (!CSS.supports('backdrop-filter', 'url(#glass)')) return
    // Reuse the last map while the dock changes width. Re-encoding the
    // canvas on every frame would block the spring and trigger React renders.
    let pending: number | undefined
    let painted = false
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      window.clearTimeout(pending)
      if (!width || !height) return
      const paint = () => {
        const url = edgeMap(width, height, parseFloat(getComputedStyle(node).borderTopLeftRadius))
        if (url) setMap({ url, width, height })
        painted = true
      }
      if (painted) pending = window.setTimeout(paint, 75)
      else paint()
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      window.clearTimeout(pending)
    }
  }, [])
  return (
    <span className="lens" ref={layer} aria-hidden="true"
      style={map ? { backdropFilter: `blur(var(--blur)) saturate(135%) url(#${id})` } : undefined}>
      {map && (
        <svg width="0" height="0" focusable="false">
          <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feImage href={map.url} width={map.width} height={map.height} preserveAspectRatio="none" result="offsets" />
            <feDisplacementMap in="SourceGraphic" in2="offsets" scale="34" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
    </span>
  )
}
