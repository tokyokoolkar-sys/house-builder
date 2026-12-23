// v51 (SPEC v51 rule 7): the street at night, in the New look: most of the neighbours' windows lit, the light poles'
// heads, and their light on the ground. No light of the scene's own, so nothing here costs more than its few triangles. Pure, so the tests can read it.
import { BufferGeometry, Color, DataTexture, DataUtils, Float32BufferAttribute, HalfFloatType, LinearFilter, RGBAFormat } from 'three'
import type { Box, Street, StreetLight } from '../site/street'
import type { Part } from './houses/parts'
import { houseGeometry, type PlacedHouse } from './houses/houseGeometry'
import { POLE } from './streetParts'

/** this share of the neighbours' rooms has its light on */
const LIT_SHARE = 0.7
/** panes within one of these cells (metres) are one room's, and lit or dark together */
const ROOM = { across: 4, up: 2.9 } as const
/** warm white and a little yellower: no two rooms have quite the same lamp */
const WINDOWS = [new Color('#ffbe78'), new Color('#ffcf96'), new Color('#ffb062')] as const
/** how far a pole's light is drawn on the ground, metres */
export const POOL_RADIUS = 11
/** the lamp's height over the ground */
const LAMP_AT = POLE.height - 0.12 - POLE.headHeight

/** 0 to 1 from three whole numbers, always the same for the same three. */
function chance(a: number, b: number, c: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453
  return v - Math.floor(v)
}

const middle = (part: Part): [number, number, number] => {
  const points = part.type === 'box' ? [part.min, part.max] : part.points
  const sum = [0, 1, 2].map((k) => points.reduce((total, p) => total + p[k], 0) / points.length)
  return [sum[0], sum[1], sum[2]]
}

/** The panes with a light behind them: a glass railing has no room behind it, and no house is mostly dark. */
export function litPanes(house: PlacedHouse, number: number): Part[] {
  const panes = house.parts.filter((part) => part.kind === 'glass' && !part.open)
  const lit = panes.filter((part) => {
    const [x, y, z] = middle(part)
    return chance(number * 31 + Math.floor(y / ROOM.up), Math.floor(x / ROOM.across), Math.floor(z / ROOM.across)) < LIT_SHARE
  })
  return lit.length * 2 < panes.length ? panes : lit
}

/** The lit windows of every neighbour, each room's in its own warm white; null when there are none. */
export function litWindows(houses: readonly PlacedHouse[]): BufferGeometry | null {
  const lit = houses.map((house, i) => ({ ...house, parts: litPanes(house, i) }))
  const geometry = houseGeometry(lit).glass
  const position = geometry.getAttribute('position')
  if (position.count === 0) {
    geometry.dispose()
    return null
  }
  const colors = new Float32Array(position.count * 3)
  // A pane's triangles are written together, so its first corner tells its room.
  for (let i = 0; i < position.count; i += 1) {
    const at = i - (i % 3)
    const [x, y, z] = [position.getX(at), position.getY(at), position.getZ(at)].map((v) => Math.floor(v / 3))
    const color = WINDOWS[Math.floor(chance(x, y, z) * WINDOWS.length)]
    const strength = 0.65 + 0.5 * chance(z, x, y)
    colors.set([color.r * strength, color.g * strength, color.b * strength], i * 3)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

const TOWARDS_ROAD = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] } as const
/** Where a pole's lamp hangs, in plan: the middle of its head. */
export function lampAt({ x, z, facing }: StreetLight): [number, number] {
  const [dx, dz] = TOWARDS_ROAD[facing]
  const out = POLE.arm - POLE.head / 2
  return [x + dx * out, z + dz * out]
}

/** The lamps' glowing undersides, one square a hair under each head, seen from below and from both sides. */
export function lampHeads(street: Street): BufferGeometry | null {
  if (street.lights.length === 0) return null
  const positions: number[] = []
  for (const light of street.lights) {
    const [x, z] = lampAt(light)
    const along = TOWARDS_ROAD[light.facing][0] !== 0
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
