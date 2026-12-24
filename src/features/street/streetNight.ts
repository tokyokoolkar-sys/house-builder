// v51 (SPEC v51 rule 7): the street at night, in the New look: the light poles' heads, and their light on the ground (the
// neighbours' windows: litNeighbours). No light of the scene's own, so nothing here costs more than its few triangles.
// Pure, so the tests can read it.
import { BufferGeometry, DataTexture, DataUtils, Float32BufferAttribute, HalfFloatType, LinearFilter, RGBAFormat } from 'three'
import type { Box, Street, StreetLight } from '../site/street'
import { POLE, TOWARDS } from './poles'

/** how far a pole's light is drawn on the ground, metres */
export const POOL_RADIUS = 11
/** the lamp's height over the ground */
const LAMP_AT = POLE.height - 0.12 - POLE.headHeight

/** Where a pole's lamp hangs, in plan: the middle of its head. */
export function lampAt({ x, z, facing }: StreetLight): [number, number] {
  const [dx, dz] = TOWARDS[facing]
  const out = POLE.arm - POLE.head / 2
  return [x + dx * out, z + dz * out]
}

/** The lamps' glowing undersides, one square a hair under each head, seen from below and from both sides. */
export function lampHeads(street: Street): BufferGeometry | null {
  if (street.lights.length === 0) return null
  const positions: number[] = []
  for (const light of street.lights) {
    const [x, z] = lampAt(light)
    const along = TOWARDS[light.facing][0] !== 0
    const [w, d] = along ? [POLE.head / 2 - 0.02, POLE.headWidth / 2 + 0.01] : [POLE.headWidth / 2 + 0.01, POLE.head / 2 - 0.02]
    const [y0, y1] = [LAMP_AT - 0.03, LAMP_AT + 0.02]
    const c = [[-w, -d], [w, -d], [w, d], [-w, d]]
    const quad = (a: number[], b: number[], e: number[], f: number[]) => positions.push(...a, ...b, ...e, ...a, ...e, ...f)
    quad(...(c.map(([a, b]) => [x + a, y0, z + b]) as [number[], number[], number[], number[]]))
    for (let i = 0; i < 4; i += 1) {
      const [p, q] = [c[i], c[(i + 1) % 4]]
      quad([x + p[0], y0, z + p[1]], [x + p[0], y1, z + p[1]], [x + q[0], y1, z + q[1]], [x + q[0], y0, z + q[1]])
    }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
}

/** How bright the ground is `away` metres from under a lamp, 1 under it: a small lamp's light on a flat ground, eased to nothing at the pool's edge. */
export function poolLight(away: number): number {
  const edge = Math.max(0, 1 - (away / POOL_RADIUS) ** 2)
  return edge * edge * (1 + (away / LAMP_AT) ** 2) ** -1.5
}

/** The lamps' light on the ground as a map seen from above, and the ground it lies over: `minX` to `minX + w`, and so for z. */
export interface LampLight {
  map: DataTexture
  minX: number
  minZ: number
  w: number
  d: number
}

/** one point of the map every this many metres: a pool is soft enough to be read between them */
const TEXEL = 0.25

/** How bright every spot of the ground is under all the lamps together (poolLight, added up); null with no lamp. */
export function lampLight(street: Street): LampLight | null {
  if (street.lights.length === 0) return null
  const lamps = street.lights.map(lampAt)
  const reach = POOL_RADIUS + TEXEL
  const [xs, zs] = [lamps.map(([x]) => x), lamps.map(([, z]) => z)]
  const [minX, minZ] = [Math.min(...xs) - reach, Math.min(...zs) - reach]
  const cols = Math.ceil((Math.max(...xs) + reach - minX) / TEXEL)
  const rows = Math.ceil((Math.max(...zs) + reach - minZ) / TEXEL)
  const light = new Float32Array(cols * rows)
  const across = Math.ceil((2 * reach) / TEXEL)
  for (const [x, z] of lamps) {
    const [i0, j0] = [Math.floor((x - reach - minX) / TEXEL), Math.floor((z - reach - minZ) / TEXEL)]
    for (let j = Math.max(0, j0); j < Math.min(rows, j0 + across + 1); j += 1) {
      for (let i = Math.max(0, i0); i < Math.min(cols, i0 + across + 1); i += 1) {
        light[j * cols + i] += poolLight(Math.hypot(minX + (i + 0.5) * TEXEL - x, minZ + (j + 0.5) * TEXEL - z))
      }
    }
  }
  const data = new Uint16Array(cols * rows * 4)
  light.forEach((lit, i) => {
    if (lit > 0) data.fill(DataUtils.toHalfFloat(lit), i * 4, i * 4 + 4)
  })
  const map = new DataTexture(data, cols, rows, RGBAFormat, HalfFloatType)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  return { map, minX, minZ, w: cols * TEXEL, d: rows * TEXEL }
}

/**
 * The triangles of `grounds` (surfaces, or flat rectangles at the lot's level) the map lies over, to be drawn once more
 * just where they are, with the light: so it ends where the ground does, and lies on nothing else. Null with none lit.
 */
export function litGround(grounds: readonly (BufferGeometry | Box)[], { minX, minZ, w, d }: LampLight): BufferGeometry | null {
  const positions: number[] = []
  const uvs: number[] = []
  const lay = (corners: readonly number[]) => {
    const [x, z] = [[corners[0], corners[3], corners[6]], [corners[2], corners[5], corners[8]]]
    if (Math.max(...x) < minX || Math.min(...x) > minX + w || Math.max(...z) < minZ || Math.min(...z) > minZ + d) return
    positions.push(...corners)
    for (let i = 0; i < 3; i += 1) uvs.push((x[i] - minX) / w, (z[i] - minZ) / d)
  }
  for (const ground of grounds) {
    if (!('isBufferGeometry' in ground)) {
      const { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } = ground
      lay([x0, 0, z0, x0, 0, z1, x1, 0, z1])
      lay([x0, 0, z0, x1, 0, z1, x1, 0, z0])
      continue
    }
    const position = ground.getAttribute('position')
    const { index } = ground
    const count = index?.count ?? position.count
    for (let i = 0; i < count; i += 3) {
      lay([0, 1, 2].flatMap((k) => {
        const at = index ? index.getX(i + k) : i + k
        return [position.getX(at), position.getY(at), position.getZ(at)]
      }))
    }
  }
  if (positions.length === 0) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  return geometry
}
