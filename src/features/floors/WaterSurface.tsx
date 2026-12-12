// A pool's water (SPEC v19 rule 5): its outline as a flat, slightly see-through sheet at the water level. Drawn only:
// it takes no ray, so clicks reach the pool's floor, and nothing walks or snaps on it.
import { MeshStandardMaterial } from 'three'
import type { FloorShape, Vec2 } from '../../core/types'
import { useFloorGeometry } from './floorGeometry'
import { waterLevel } from './water'

const WATER_OPACITY = 0.62
const noRaycast = () => null

/** One material for every pool: a clear blue with a little shine, both sides so it shows from under the rim too. */
const water = new MeshStandardMaterial({ color: '#3f86bd', transparent: true, opacity: WATER_OPACITY, roughness: 0.15, metalness: 0.05, depthWrite: false })

export function WaterSurface({ outline, floor, bottom }: { outline: readonly Vec2[]; floor: FloorShape; bottom: number }) {
  const y = waterLevel(floor, bottom)
  const geometry = useFloorGeometry(outline, y ?? 0)
  if (y === null) return null
  return <mesh geometry={geometry} material={water} raycast={noRaycast} renderOrder={1} />
}
