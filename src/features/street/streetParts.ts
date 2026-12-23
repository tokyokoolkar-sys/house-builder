// v45 (SPEC v45 C7, C8): the street's furniture as plain shapes: each lot's boundary and the light poles as house-module
// parts (drawn with the houses' detail, one mesh). The garden trees are grown (gardenPlants.ts).
import { BOUNDARIES, type BoundaryKind, type Street } from '../site/street'
import { Parts, type Paint, type Part } from './houses/parts'

/** a light pole's sizes (rule C8) */
export const POLE = { height: 6, side: 0.12, arm: 1.4, head: 0.5, headHeight: 0.12, headWidth: 0.2 } as const
const BOUNDARY_PAINT: Record<BoundaryKind, Paint> = { wall: 'render', fence: 'timber', hedge: 'hedge' }

/** Every lot's boundary and every light pole, as detail parts in plan (rule C8). */
export function streetParts(street: Street): Part[] {
  const parts = new Parts()
  for (const lot of street.lots) {
    if (!lot.boundary) continue
    const { thickness, height } = BOUNDARIES[lot.boundary.kind]
    const t = thickness / 2
    for (const s of lot.boundary.segments) {
      parts.box(Math.min(s.x0, s.x1) - t, 0, Math.min(s.z0, s.z1) - t, Math.max(s.x0, s.x1) + t, height, Math.max(s.z0, s.z1) + t, BOUNDARY_PAINT[lot.boundary.kind], 'detail')
    }
  }
  // on wire poles the lamps are drawn with them (wires.ts)
  if (street.wires.length > 0) return parts.list
  const h = POLE.side / 2
  for (const light of street.lights) {
    const { x, z } = light
    parts.box(x - h, 0, z - h, x + h, POLE.height, z + h, 'dark', 'detail')
    // the arm and the head reach from the pole's top towards the road: along +z at facing 0, +x at 90, -z at 180, -x at 270
    const [dx, dz] = light.facing === 0 ? [0, 1] : light.facing === 90 ? [1, 0] : light.facing === 180 ? [0, -1] : [-1, 0]
    const reach = (from: number, to: number, half: number, y0: number, y1: number) => {
      const [ax, az] = [x + dx * from, z + dz * from]
      const [bx, bz] = [x + dx * to, z + dz * to]
      const [hx, hz] = [dz !== 0 ? half : 0, dx !== 0 ? half : 0]
      parts.box(Math.min(ax, bx) - hx, y0, Math.min(az, bz) - hz, Math.max(ax, bx) + hx, y1, Math.max(az, bz) + hz, 'dark', 'detail')
    }
    reach(h, POLE.arm, 0.04, POLE.height - 0.12, POLE.height - 0.04)
    reach(POLE.arm - POLE.head, POLE.arm, POLE.headWidth / 2, POLE.height - 0.12 - POLE.headHeight, POLE.height - 0.12)
  }
  return parts.list
}
