import { Icon } from '../../../components/Icon'
import type { DrawingStroke } from '../../../lib/types'
import type { Brush, Tool } from './DrawingBoard'

const labels = { select: '选择', eraser: '橡皮擦', pen: '钢笔', marker: '马克笔', highlighter: '荧光笔' }
const tools: Tool[] = ['select', 'eraser', 'pen', 'marker', 'highlighter']
const colors = [
  ['黑色', '#000000'], ['红色', '#ff5252'], ['黄色', '#ffeb3b'], ['绿色', '#00c853'],
  ['天蓝色', '#00b0ff'], ['品红色', '#d500f9'], ['棕色', '#8d6e63'],
  ['白色', '#ffffff'], ['深红色', '#b02b10'], ['橙色', '#f58600'], ['草绿色', '#558b2f'],
  ['深蓝色', '#06599c'], ['紫色', '#8e24aa'], ['深棕色', '#4e342e'],
  ['灰色', '#90a4ae'], ['粉色', '#ff4081'], ['珊瑚色', '#ff7043'], ['黄绿色', '#aeea00'],
  ['蓝色', '#304ffe'], ['蓝紫色', '#7c4dff'], ['青绿色', '#1de9b6'],
  ['浅灰色', '#cfd8dc'], ['浅粉色', '#f8bbd0'], ['浅橙色', '#ffccbc'], ['浅黄色', '#f0f4c3'],
  ['浅蓝色', '#9fa8da'], ['浅紫色', '#d1c4e9'], ['浅青色', '#b2dfdb'],
]
const widths = [1, 2, 4, 7, 11, 16, 22, 28]

export const defaultBrushes: Record<DrawingStroke['tool'], Brush> = {
  pen: { tool: 'pen', color: '#00b0ff', width: 7 },
  marker: { tool: 'marker', color: '#ff5252', width: 11 },
  highlighter: { tool: 'highlighter', color: '#8e24aa', width: 22 },
}

function ToolIcon({ tool, accent }: { tool: Tool; accent: string }) {
  const shapes = {
    select: <>
      <rect x="3" y="3" width="18" height="18" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="2.7 2.4" />
      <path fill={accent} d="M15 15h7v2.5h-2.9l4 4-1.7 1.7-4-4V22H15Z" />
    </>,
    eraser: <>
      <path d="m2.2 16.2 12.4-12.4a2 2 0 0 1 2.8 0l4.2 4.3a2 2 0 0 1 0 2.8L10.5 22h-5l-3.3-3a2 2 0 0 1 0-2.8Z" />
      <path fill={accent} d="M15 20h7v2h-9Z" />
    </>,
    pen: <>
      <path d="M2 18 12 8l4 4L6 22H2Z" />
      <path fill={accent} d="m6 9 6.8-6.8a1 1 0 0 1 1.4 0L16 4l1.4-1.4a1 1 0 0 1 1.4 0l3 3a1 1 0 0 1 0 1.4l-5 5-4.8-4.8L14 5l-.6-.6-6 6Z" />
    </>,
    marker: <>
      <path d="m3 17 8.2-8.2 4.6 4.6-8.2 8.2-.9-.9-1.4 1.4a2.1 2.1 0 0 1-3-3l1.5-1.4Z" />
      <path fill={accent} d="m12 7.6 5.6-5.5a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8l-5.6 5.5Z" />
    </>,
    highlighter: <>
      <path d="m0 23 3.8-3.8-.6-.6a1.6 1.6 0 0 1 0-2.3l7.5-7.5 5.8 5.8-7.5 7.5a1.6 1.6 0 0 1-2.3 0l-.6-.6L4.6 23Z" />
      <path fill={accent} d="m11.7 7.6 5.4-5.4a2 2 0 0 1 2.8 0l3 3a2 2 0 0 1 0 2.8l-5.4 5.4Z" />
    </>,
  }
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{shapes[tool]}</svg>
}

interface DrawingToolsProps {
  brush: Brush
  expanded: boolean
  empty: boolean
  onPick: (tool: Tool) => void
  onChange: (brush: Brush) => void
  onClear: () => void
  onCollapse: () => void
}

export function DrawingTools({ brush, expanded, empty, onPick, onChange, onClear, onCollapse }: DrawingToolsProps) {
  return (
    <div className="drawing-tools">
      <div className="drawing-instruments" role="group" aria-label="绘画工具">
        {tools.map(tool => {
          const active = tool === brush.tool
          const accent = tool === 'select' || tool === 'eraser' ? '#4285ed' : brush.color
          return (
            <button type="button" key={tool} aria-pressed={active} aria-label={labels[tool]}
              aria-expanded={tool === 'select' ? undefined : active && expanded}
              title={labels[tool]} onClick={() => onPick(tool)}>
              <ToolIcon tool={tool} accent={active ? accent : 'currentColor'} />
            </button>
          )
        })}
      </div>
      {expanded && (brush.tool === 'eraser' ? (
        <button className="drawing-clear" type="button" disabled={empty} onClick={onClear}>清空画布</button>
      ) : (
        <div className="drawing-palette">
          <div className="drawing-colors" role="group" aria-label="颜色">
            {colors.map(([name, color]) => (
              <button type="button" key={color} aria-label={name} title={name} aria-pressed={color === brush.color}
                onClick={() => onChange({ ...brush, color })}>
                <i style={{ backgroundColor: color }} />
              </button>
            ))}
            <button type="button" aria-label="收起调色板" onClick={onCollapse}><Icon name="chevronDown" size={23} /></button>
          </div>
          <div className="drawing-widths" role="group" aria-label="笔画粗细">
            {widths.map((width, i) => (
              <button type="button" key={width} aria-label={`粗细 ${i + 1}`} title={`${width} px`}
                aria-pressed={width === brush.width} onClick={() => onChange({ ...brush, width })}>
                <i style={{ width: Math.max(2, width) }} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
