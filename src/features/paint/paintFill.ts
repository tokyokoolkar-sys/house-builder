// How Paint shows what it lies over, and what a stroke has passed.
import { DoubleSide, MeshBasicMaterial } from 'three'
import { COLOR_POP } from '../../core/constants'

/** Lies on the surface it covers: pulled toward the camera, never written to depth. */
const overlay = (color: string) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    side: DoubleSide,
    toneMapped: false,
  })
export const hoverFill = overlay(COLOR_POP)
/** while a stroke is made, what it has passed over shows in the colour it is about to get */
export const strokeFill = overlay(COLOR_POP)
