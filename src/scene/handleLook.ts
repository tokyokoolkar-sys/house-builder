// How every handle looks (SPEC v9 Q3): white at rest, pop while hovered or held, with a dark rim
// so that white still reads on pale plaster and grass.
import type { Camera } from 'three'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'
import { NO_OUTLINE } from './atmosphere/glow'
import { rendererChoice } from './renderer'

/** a handle's colour: pop while hovered or held, else white */
export const handleColor = (active: boolean): string => (active ? COLOR_POP : HANDLE_COLOR)

/** the rim drawn just behind a handle, a little larger than it */
export const HANDLE_RIM_COLOR = '#524940'
/**
 * v57: how every rim is drawn. Nothing of what is behind comes through: it is laid over the light itself, before that
 * becomes a picture, and a sky gives up to four times what is shown as white, so of a rim that let some of it through
 * nothing was left but white. `transparent` only for its place among what is drawn. In WebGPU it bears a mark as well, so
 * that no outline is laid over it (glow.ts); WebGL has no use for that, and would let the page through there.
 */
export const HANDLE_RIM = {
  color: HANDLE_RIM_COLOR,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  ...(rendererChoice() === 'webgpu' ? NO_OUTLINE : {}),
} as const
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
