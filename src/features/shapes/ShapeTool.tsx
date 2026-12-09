// The shape tool: a click on the ground places the card's shape. Mounted only while the tool is active.
import { useActiveLevel } from '../../core/levels'
import { useGroundPointer } from '../../scene/groundPointer'
import { placeShape } from './shapeRules'
import { useShapeTool } from './shapeToolStore'

/** A left click that travelled further than this was a camera drag, not a placement. */
const CLICK_SLOP_PX = 4

export function ShapeTool() {
  // Shapes stand on the active level: its floor is the plane the tool works on.
  const active = useActiveLevel()
  useGroundPointer(active.base, {
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      const { kind, mode } = useShapeTool.getState()
      // The knife draws on wall faces, which comes in a later phase.
      if (kind === 'knife') return
      placeShape(point, kind, mode)
    },
  })
  return null
}
