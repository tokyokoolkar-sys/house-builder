// The camera mode switch (SPEC v14 rules 3 and 6): the one way the top bar's switch and the keys change the camera.
// Orbit and Plan are editing modes; Elevation and Walk only look, so choosing one enters View mode (v8.1), and
// choosing Orbit or Plan from one leaves it, putting back exactly what View mode puts back.
import type { CameraMode } from '../../core/types'
import { useUI } from '../../core/ui'
import { enterView, leaveView } from './view'

/** Whether this mode is one of View mode's (nothing editable). */
export const isLookingMode = (mode: CameraMode): boolean => mode === 'elevation' || mode === 'walk'

/** Switches to this camera mode, entering or leaving View mode with it. The mode already active does nothing. */
export function chooseCameraMode(mode: CameraMode): void {
  const { cameraMode, viewing } = useUI.getState()
  // Plan pressed in View mode (entered with V from Plan) still leaves View mode.
  if (cameraMode === mode && !(viewing && !isLookingMode(mode))) return
  if (isLookingMode(mode)) {
    if (!useUI.getState().viewing) enterView()
    // Reference pictures have no View mode, so no looking mode either.
    if (!useUI.getState().viewing) return
  } else if (useUI.getState().viewing) {
    // One change: leaving View mode straight into the chosen mode, never through the one it would put back.
    leaveView(mode)
    return
  }
  useUI.getState().setCameraMode(mode)
}

/** T: Orbit and Plan in turn while editing; from View mode, out of it into Plan. */
export function togglePlan(): void {
  const { viewing, cameraMode } = useUI.getState()
  if (viewing) {
    leaveView('plan')
    return
  }
  chooseCameraMode(cameraMode === 'plan' ? 'orbit' : 'plan')
}

/** Elevation's ← and →: the next side round the house, -1 or +1, wrapping. */
export function stepElevationSide(step: 1 | -1): void {
  const { elevationSide, setElevationSide } = useUI.getState()
  setElevationSide(((elevationSide + step + 4) % 4) as 0 | 1 | 2 | 3)
}
