// One material per finish, shared by every wall, plus its selected variant.
import { MeshStandardMaterial } from 'three'
import { COLOR_POP } from '../../core/constants'
import { resolveColor } from '../../core/finishes'
import type { WallFinish } from '../../core/types'

const SELECTED_GLOW = 0.45
const cache = new Map<string, MeshStandardMaterial>()

/** Drawn from the colour alone until the v6 textures land. */
export function wallMaterial(finish: WallFinish, selected: boolean): MeshStandardMaterial {
  const color = resolveColor(finish.color)
  const key = `${finish.kind}:${color}:${selected}`
  let material = cache.get(key)
  if (!material) {
    material = new MeshStandardMaterial({
      color,
      roughness: 0.92,
      emissive: selected ? COLOR_POP : '#000000',
      emissiveIntensity: selected ? SELECTED_GLOW : 0,
    })
    cache.set(key, material)
  }
  return material
}
