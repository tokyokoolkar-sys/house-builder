// v57 (SPEC v57 rule 12): whether the next shape adds or cuts, in the strip's head.
import { SHAPE_MODES } from '../../core/constants'
import type { ShapeMode } from '../../core/types'
import { useShapeTool } from '../shapes/shapeToolStore'
import { PRESET_MODES } from '../shapes/wallSnap'
import { MODE_NAMES } from './shapeModeNames'

const FIXED = { niche: 'A niche always cuts', shelf: 'A shelf always adds' } as const

/** A niche and a shelf are what they are: the two show it and cannot be pressed. What the knife makes is said by the pull of its arrow, after it. */
export function ShapeHead() {
  const mode = useShapeTool((s) => s.mode)
  const preset = useShapeTool((s) => s.preset)
  const knife = useShapeTool((s) => s.kind === 'knife')
  if (knife && !preset) return null
  const lit: ShapeMode = preset ? PRESET_MODES[preset] : mode
  return (
    <div className="strip-buttons" role="group" aria-label="Adds or cuts">
      {SHAPE_MODES.map((one) => (
        <button
          key={one}
          type="button"
          className="strip-button"
          aria-pressed={lit === one}
          disabled={preset !== null}
          title={preset ? FIXED[preset] : undefined}
          onClick={() => useShapeTool.setState({ mode: one })}
        >
          {MODE_NAMES[one]}
        </button>
      ))}
    </div>
  )
}
