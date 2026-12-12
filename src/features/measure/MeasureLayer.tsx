// Always mounted inside the canvas; the tool itself mounts only for the measure tool in editing (SPEC v14 rule 12).
import { useUI } from '../../core/ui'
import { isLookingMode } from '../view/cameraMode'
import { MeasureTool } from './MeasureTool'

/** View mode and the looking modes (Elevation, Walk) place nothing, so the tool stays away from them. */
export function MeasureLayer() {
  const tool = useUI((s) => s.tool)
  const viewing = useUI((s) => s.viewing)
  const mode = useUI((s) => s.cameraMode)
  return tool === 'measure' && !viewing && !isLookingMode(mode) ? <MeasureTool /> : null
}
