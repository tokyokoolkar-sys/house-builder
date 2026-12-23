// v51 (SPEC v51 rule 7): the street at night, in the New look: most of the neighbours' windows lit, the light poles'
// heads, and the pool of light on the ground under each. All of it flat meshes: no light of the scene's own, so nothing
// here costs more than its few triangles. Pure, so the tests can read it.
import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three'
import type { Street, StreetLight } from '../site/street'
import { SHADOW_LIFT } from './groundShadows'
import type { Part } from './houses/parts'
import { houseGeometry, type PlacedHouse } from './houses/houseGeometry'
import { carriageOutline, KERB_HEIGHT } from './streetGeometry'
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
const SIDES = 32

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

/**
 * The pools of light on the ground, one centimetre over it: at the lot's level round the carriageways, and on them. The
 * brightness is in the colour of each corner, so each pool is cut into rings fine enough for it to look round and soft.
 */
export function lampPools(street: Street): BufferGeometry | null {
  if (street.lights.length === 0) return null
  const snap = (v: number) => Math.round(v * 1e4) / 1e4 || 0
  const roads = carriageOutline(street).map((ring): Polygon => [ring.map(([x, z]): [number, number] => [snap(x), snap(z)])])
  const road: MultiPolygon = roads.length > 0 ? polygonClipping.union(roads[0], ...roads.slice(1)) : []
  const positions: number[] = []
  const colors: number[] = []
  for (const light of street.lights) {
    const [cx, cz] = lampAt(light)
    const lay = (shape: MultiPolygon, y: number) => {
      for (const polygon of shape) {
        const [outer, ...holes] = polygon.map((ring) => ring.slice(0, -1).map(([x, z]) => new Vector2(x, z)))
        if (!outer || outer.length < 3) continue
        const points = [outer, ...holes].flat()
        for (const [a, b, c] of ShapeUtils.triangulateShape(outer, holes)) {
          const [p, q, r] = [points[a], points[b], points[c]]
          const turn = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
          if (Math.abs(turn) < 1e-9) continue
          for (const v of turn < 0 ? [p, q, r] : [p, r, q]) {
            positions.push(v.x, y, v.y)
            const lit = poolLight(Math.hypot(v.x - cx, v.y - cz))
            colors.push(lit, lit, lit)
          }
        }
      }
    }
    for (const piece of rings(snap(cx), snap(cz), snap)) {
      lay(road.length > 0 ? polygonClipping.difference(piece, road) : [piece], SHADOW_LIFT)
      if (road.length > 0) lay(polygonClipping.intersection(piece, road), -KERB_HEIGHT + SHADOW_LIFT)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

const RINGS = [0, 0.8, 1.6, 2.4, 3.3, 4.3, 5.4, 6.6, 8, 9.4, POOL_RADIUS]

/** A pool's disc as four-cornered pieces, ring by ring. */
function* rings(cx: number, cz: number, snap: (v: number) => number): Generator<Polygon> {
  const at = (radius: number, i: number): [number, number] => {
    const turn = ((i % SIDES) / SIDES) * Math.PI * 2
    return [snap(cx + Math.cos(turn) * radius), snap(cz + Math.sin(turn) * radius)]
  }
  for (let k = 0; k + 1 < RINGS.length; k += 1) {
    for (let i = 0; i < SIDES; i += 1) {
      const [a, b, c, d] = [at(RINGS[k], i), at(RINGS[k + 1], i), at(RINGS[k + 1], i + 1), at(RINGS[k], i + 1)]
      yield [k === 0 ? [a, b, c, a] : [a, b, c, d, a]]
    }
  }
}
