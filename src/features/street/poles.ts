// v45 (SPEC v45 C8), v53 (SPEC v53 rule 26): the street's lamps on their poles, in plan: x and z as the street has them.
import type { Facing, StreetLight } from '../site/street'
import type { Faces } from './neighbours/faces'
import { Kit } from './neighbours/kit'
import type { Paint } from './neighbours/paints'

/** a light pole's sizes (SPEC v45 rule C8) */
export const POLE = { height: 6, side: 0.12, arm: 1.4, head: 0.5, headHeight: 0.12, headWidth: 0.2 } as const

/** The way a facing goes in plan. */
export const TOWARDS: Record<Facing, readonly [number, number]> = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }

/** A box from `from` to `to` metres out from a pole towards the road, `half` to either side. */
export function reach(kit: Kit, { x, z, facing }: StreetLight, from: number, to: number, half: number, y0: number, y1: number, paint: Paint): void {
  const [dx, dz] = TOWARDS[facing]
  const [ax, az, bx, bz] = [x + dx * from, z + dz * from, x + dx * to, z + dz * to]
  const [hx, hz] = dx === 0 ? [half, 0] : [0, half]
  kit.box(Math.min(ax, bx) - hx, y0, Math.min(az, bz) - hz, Math.max(ax, bx) + hx, y1, Math.max(az, bz) + hz, paint)
}

/** A lamp's arm, out from its pole, and the head under the end of it. */
export function lamp(kit: Kit, light: StreetLight, pole: number, paint: Paint): void {
  const top = POLE.height - 0.12
  reach(kit, light, pole, POLE.arm, 0.04, top, top + 0.08, paint)
  reach(kit, light, POLE.arm - POLE.head, POLE.arm, POLE.headWidth / 2, top - POLE.headHeight, top - 0.001, paint)
}

/** The poles of the streets whose lamps have poles of their own. */
export function lightPoles(lights: readonly StreetLight[]): Faces {
  const kit = new Kit()
  const half = POLE.side / 2
  for (const light of lights) {
    const { x, z } = light
    kit.box(x - half, 0, z - half, x + half, POLE.height, z + half, 'wall0')
    lamp(kit, light, half, 'wall0')
  }
  return kit.solid
}
