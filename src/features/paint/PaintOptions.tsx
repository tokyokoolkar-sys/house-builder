import { WALL_COLOR_HEX, WALL_COLORS } from '../../core/constants'
import type { WallColor } from '../../core/types'
import { useUI } from '../../core/ui'
import './paint.css'

const NAMES: Record<WallColor, string> = {
  chalk: 'Chalk',
  sand: 'Sand',
  sage: 'Sage',
  clay: 'Clay',
  slate: 'Slate',
  ink: 'Ink',
}

export function PaintOptions() {
  const paintColor = useUI((s) => s.paintColor)
  const setPaintColor = useUI((s) => s.setPaintColor)
  return (
    <div className="paint-swatches" role="group" aria-label="Wall colour">
      {WALL_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className="paint-swatch"
          aria-pressed={color === paintColor}
          onClick={() => setPaintColor(color)}
        >
          <span className="paint-chip" style={{ background: WALL_COLOR_HEX[color] }} aria-hidden="true" />
          <span>{NAMES[color]}</span>
        </button>
      ))}
    </div>
  )
}
