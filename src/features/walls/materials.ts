// One material per paint colour, shared by every wall, plus its selected variant.
import { MeshStandardMaterial } from 'three'
import { COLOR_POP, WALL_COLOR_HEX } from '../../core/constants'
import type { WallColor } from '../../core/types'

const SELECTED_GLOW = 0.45
const cache = new Map<string, MeshStandardMaterial>()

export function wallMaterial(color: WallColor, selected: boolean): MeshStandardMaterial {
  const key = `${color}:${selected}`
  let material = cache.get(key)
  if (!material) {
    material = new MeshStandardMaterial({
      color: WALL_COLOR_HEX[color],
      roughness: 0.92,
      emissive: selected ? COLOR_POP : '#000000',
      emissiveIntensity: selected ? SELECTED_GLOW : 0,
    })
    cache.set(key, material)
  }
  return material
}
