// How every handle looks (SPEC v9 Q3): white at rest, pop while hovered or held, with a soft dark rim
// so that white still reads on pale plaster and grass.
import type { Camera } from 'three'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'

/** a handle's colour: pop while hovered or held, else white */
export const handleColor = (active: boolean): string => (active ? COLOR_POP : HANDLE_COLOR)

/** the rim drawn just behind a handle, a little larger than it */
export const HANDLE_RIM_COLOR = '#3b3129'
export const HANDLE_RIM_OPACITY = 0.55
/** a round handle's rim, as a share of its radius */
export const HANDLE_RIM_SCALE = 1.3

/**
 * How many screen pixels one metre covers at a point this far in front of the camera (its view-space depth). An
 * orthographic camera (Plan, Elevation) has the same scale at every depth; reading its depth as a perspective one
 * did drew every handle in Plan about 60 times too big, over the whole view (found 2026-12-13, present since v14).
 */
export function pixelsPerMetre(camera: Camera, height: number, depth: number): number {
  const scale = (camera.projectionMatrix.elements[5] * height) / 2
  return (camera as Camera & { isOrthographicCamera?: boolean }).isOrthographicCamera ? scale : scale / Math.max(depth, 1e-3)
}
