// v57 (SPEC v57 rule 19): whether a shape adds or cuts, in its bar.
import { SHAPE_MODES } from '../../core/constants'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { ShapeMode as Mode } from '../../core/types'
import { setShapeMode } from '../shapes/shapeRules'
import { everyOf, type Which } from './kinds/record'

const MODE_NAMES: Record<Mode, string> = { solid: 'Adds', cut: 'Cuts' }

/** Side by side, none of them lit where several differ. */
export function ShapeMode(which: Which) {
  const shapes = useHouse((s) => s.doc.shapes)
  const ids = everyOf(which).filter((id) => Object.hasOwn(shapes, id))
  if (ids.length === 0) return null
  const { value, mixed } = shared(ids, (id) => shapes[id].mode)
  return (
    <div className="strip-buttons" role="group" aria-label="Adds or cuts">
      {SHAPE_MODES.map((mode) => (
        <button key={mode} type="button" className="strip-button" aria-pressed={!mixed && value === mode} onClick={() => void setShapeMode(ids, mode)}>
          {MODE_NAMES[mode]}
        </button>
      ))}
    </div>
  )
}
