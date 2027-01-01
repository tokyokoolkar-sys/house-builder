// A pool's water (SPEC v19 rule 5): its outline as a flat, slightly see-through sheet at the water level. Drawn only:
// it takes no ray, so clicks reach the pool's floor, and nothing walks or snaps on it.
import type { FloorShape, Vec2 } from '../../core/types'
import { useFloorGeometry } from './floorGeometry'
import { waterMaterial } from './materials'
import { waterLevel } from './water'

const noRaycast = () => null

export function WaterSurface({ outline, floor, bottom }: { outline: readonly Vec2[]; floor: FloorShape; bottom: number }) {
  const y = waterLevel(floor, bottom)
  const geometry = useFloorGeometry(outline, y ?? 0)
  if (y === null) return null
  return <mesh geometry={geometry} material={waterMaterial} raycast={noRaycast} renderOrder={1} />
}
