import { PALETTE_HEX } from '../../core/constants'
import { useUI } from '../../core/ui'
import './paint.css'

// v5's six; the v6 finish picker replaces this card.
const COLORS = ['chalk', 'sand', 'sage', 'clay', 'slate', 'ink'] as const
const NAMES: Record<(typeof COLORS)[number], string> = {
  chalk: 'Chalk',
  sand: 'Sand',
  sage: 'Sage',
  clay: 'Clay',
  slate: 'Slate',
  ink: 'Ink',
}

export function PaintOptions() {
  const paintFinish = useUI((s) => s.paintFinish)
  const setPaintFinish = useUI((s) => s.setPaintFinish)
  return (
    <div className="paint-swatches" role="group" aria-label="Wall colour">
      {COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className="paint-swatch"
          aria-pressed={color === paintFinish.color}
          onClick={() => setPaintFinish({ ...paintFinish, color })}
        >
          <span className="paint-chip" style={{ background: PALETTE_HEX[color] }} aria-hidden="true" />
          <span>{NAMES[color]}</span>
        </button>
      ))}
    </div>
  )
}
