// v53 (SPEC v53 rules 1 to 6): the street's own sun shadow, beside the house's. One map over both would blur the house's,
// and a neighbour in the house's map would have it drawn again. So what the street casts stands on a layer of its own,
// drawn into a map of its own through a light that lights nothing; the sun is then the darker of its two shadows.
import { Box3, DirectionalLight, Vector3, type Mesh } from 'three'
import { touchAlone } from '../../core/look'
import { aimShadow, fitShadow, SHADOW_EDGE } from './sunLight'

/** The street's casters are on this layer alone: no camera draws it but the street's shadow. */
export const STREET_LAYER = 3
/** What only bounced light meets of the street, drawn by nothing. */
export const HULL_LAYER = 4

/**
 * Texels a side, street or no street: WebGPURenderer renews what it bound to a resized map only for lights that stand in
 * the scene (NodeMaterialObserver), so a map that changed size left it drawing with one it had destroyed.
 */
const SIZE = touchAlone() ? 2048 : 4096

export function createStreetLight(): DirectionalLight {
  const light = new DirectionalLight('#ffffff', 0)
  light.name = 'street'
  light.castShadow = true
  Object.assign(light.shadow, SHADOW_EDGE, { autoUpdate: false, needsUpdate: true })
  light.shadow.mapSize.setScalar(SIZE)
  light.shadow.camera.layers.set(STREET_LAYER)
  return light
}

/** Where the sun is seen from everywhere, whichever way its own light has been moved to fit the house. */
export const towardsSun = (sun: DirectionalLight, into = new Vector3()): Vector3 => into.copy(sun.position).sub(sun.target.position).normalize()

/** Fits the street's shadow to its casters, as `sun` now lights them. */
export function fitStreet(street: DirectionalLight, sun: DirectionalLight, casters: readonly Mesh[]): void {
  const box = new Box3()
  const piece = new Box3()
  for (const { geometry, matrixWorld } of casters) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    box.union(piece.copy(geometry.boundingBox!).applyMatrix4(matrixWorld))
  }
  if (box.isEmpty()) box.set(new Vector3(), new Vector3())
  aimShadow(street, fitShadow(box, towardsSun(sun)))
}
