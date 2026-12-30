// v53 (SPEC v53 rules 10 to 12): the neighbours' houses as three.js draws them: all of a street's in one mesh of walls and
// one of glass, the hull bounced light meets, and at night the panes with a light behind them.
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { mixSeed, seededRandom } from '../../../core/random'
import { atOnce, type Steps } from '../../../core/steps'
import { NO_ROOM, type Faces } from './faces'
import type { NeighbourHouse } from './neighbour'
import { PAINTS, type Palette } from './paints'

/** A house where it stands: the middle of its lot's front edge in plan, and the way it faces. */
export interface PlacedNeighbour {
  house: NeighbourHouse
  seed: number
  x: number
  z: number
  /** 0 = +z, 90 = +x, 180 = -z, 270 = -x */
  facing: 0 | 90 | 180 | 270
}

const TURNS = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] } as const

/** A spot of a house's frame in plan. */
export function placed({ x, z, facing }: Pick<PlacedNeighbour, 'x' | 'z' | 'facing'>, u: number, v: number): [number, number] {
  const [c, s] = TURNS[facing]
  return [x + u * c + v * s, z - u * s + v * c]
}

const PAINT_OF = 'paint'
const PAINTED_IN = 'paintedIn'
type Placed = Pick<PlacedNeighbour, 'x' | 'z' | 'facing'> & { house: Pick<NeighbourHouse, 'solid' | 'glass' | 'hull'> }

/** One mesh of the `part` of every house, a house at a time: a whole street of them took 25 ms. It has no colours until it is painted. */
function* joined(houses: readonly Placed[], part: 'solid' | 'glass' | 'hull', keep?: (house: number, triangle: number) => boolean): Steps<BufferGeometry> {
  const triangles = houses.reduce((sum, { house }) => sum + house[part].count, 0)
  const position = new Float32Array(triangles * 9)
  const normal = new Int8Array(triangles * 9)
  const paint = new Uint8Array(triangles)
  // one for all: a street has tens of thousands of triangles, and lists of their own for each took most of its time
  const corners = new Float64Array(9)
  let n = 0
  for (const [h, at] of houses.entries()) {
    const faces: Faces = at.house[part]
    const [c, s] = TURNS[at.facing]
    for (let i = 0; i < faces.count; i += 1) {
      if (keep && !keep(h, i)) continue
      for (let k = 0; k < 3; k += 1) {
        const from = i * 9 + k * 3
        const [u, v] = [faces.corners[from], faces.corners[from + 2]]
        corners[k * 3] = at.x + u * c + v * s
        corners[k * 3 + 1] = faces.corners[from + 1]
        corners[k * 3 + 2] = at.z - u * s + v * c
      }
      const [ax, ay, az] = [corners[3] - corners[0], corners[4] - corners[1], corners[5] - corners[2]]
      const [bx, by, bz] = [corners[6] - corners[0], corners[7] - corners[1], corners[8] - corners[2]]
      const [outX, outY, outZ] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
      const long = Math.hypot(outX, outY, outZ)
      position.set(corners, n * 9)
      for (let k = 0; k < 3; k += 1) {
        normal[(n * 3 + k) * 3] = Math.round((outX / long) * 127)
        normal[(n * 3 + k) * 3 + 1] = Math.round((outY / long) * 127)
        normal[(n * 3 + k) * 3 + 2] = Math.round((outZ / long) * 127)
      }
      paint[n] = faces.paints[i]
      n += 1
    }
    yield
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position.slice(0, n * 9), 3))
  geometry.setAttribute('normal', new BufferAttribute(normal.slice(0, n * 9), 3, true))
  geometry.userData[PAINT_OF] = paint.slice(0, n)
  geometry.computeBoundingSphere()
  return geometry
}

/** Gives a mesh of houses the colours of a palette, if it does not have them: its shape is left alone. */
export function paint(geometry: BufferGeometry, palette: Palette): void {
  if (geometry.userData[PAINTED_IN] === palette) return
  geometry.userData[PAINTED_IN] = palette
  const names: Uint8Array = geometry.userData[PAINT_OF]
  const colours = PAINTS.map((name) => new Color(palette[name]))
  const attribute = (geometry.getAttribute('color') as BufferAttribute | undefined) ?? new BufferAttribute(new Float32Array(names.length * 9), 3)
  names.forEach((name, i) => {
    for (let k = 0; k < 3; k += 1) attribute.setXYZ(i * 3 + k, colours[name].r, colours[name].g, colours[name].b)
  })
  attribute.needsUpdate = true
  geometry.setAttribute('color', attribute)
}

export interface NeighbourGeometry {
  solid: BufferGeometry
  glass: BufferGeometry
  hull: BufferGeometry
}

export const neighbourGeometry = (houses: readonly PlacedNeighbour[]): NeighbourGeometry => atOnce(neighbourSteps(houses))

/** The same a house at a time. */
export function* neighbourSteps(houses: readonly PlacedNeighbour[]): Steps<NeighbourGeometry> {
  return { solid: yield* joined(houses, 'solid'), glass: yield* joined(houses, 'glass'), hull: yield* joined(houses, 'hull') }
}

/** One mesh of faces that are in plan already: the street's own things, which belong to no house. */
export const planGeometry = (solid: Faces): BufferGeometry => atOnce(joined([{ x: 0, z: 0, facing: 0, house: { solid, glass: solid, hull: solid } }], 'solid'))

/** this share of the neighbours' rooms has its light on */
const LIT_SHARE = 0.7
/** warm white and a little yellower: no two rooms have quite the same lamp */
const LAMPS = [new Color('#ffbe78'), new Color('#ffcf96'), new Color('#ffb062')] as const

/** The rooms of a house whose light is on, each with its lamp's colour; never none. */
export function litRooms({ house, seed }: Pick<PlacedNeighbour, 'house' | 'seed'>): Map<number, Color> {
  const rooms = [...new Set(house.glass.rooms)].filter((room) => room !== NO_ROOM).sort((a, b) => a - b)
  const random = seededRandom(mixSeed(seed, 77))
  const lamps = rooms.map((room) => {
    const [on, which, strength] = [random() < LIT_SHARE, random(), 0.65 + 0.5 * random()]
    return { room, on, lamp: LAMPS[Math.floor(which * LAMPS.length)].clone().multiplyScalar(strength) }
  })
  const lit = lamps.filter(({ on }) => on)
  return new Map((lit.length * 2 < lamps.length ? lamps : lit).map(({ room, lamp }) => [room, lamp]))
}

/** The panes of every lit room; null with none. */
export function litNeighbours(houses: readonly PlacedNeighbour[]): BufferGeometry | null {
  const lamps = houses.map(litRooms)
  const colours: number[] = []
  const geometry = atOnce(joined(houses, 'glass', (h, i) => {
    const lamp = lamps[h].get(houses[h].house.glass.rooms[i])
    if (lamp) for (let k = 0; k < 3; k += 1) colours.push(lamp.r, lamp.g, lamp.b)
    return lamp !== undefined
  }))
  if (colours.length === 0) {
    geometry.dispose()
    return null
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  return geometry
}
