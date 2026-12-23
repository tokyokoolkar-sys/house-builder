// v53 (SPEC v53 rules 22 to 25): one house of the tight Japanese street: small and detached, almost touching the next, of
// five kinds, with a low wall and a shrub before it and a small walled garden behind.
import { randomTools, seededRandom } from '../../../core/random'
import { Body, Kit, tan, type Plan, type Spot, type WindowLook } from './kit'
import { lotWidths } from './lotWidths'
import type { HouseBuilder, HousePlant, NeighbourHouse, Rect } from './neighbour'
import { ACCENTS, DOORS, ROOFS, WALLS, type Paint } from './paints'

const STOREY = 2.75
const KINDS = ['balcony', 'bay', 'step', 'skirt', 'tall'] as const
type Kind = (typeof KINDS)[number]
/** the widest share of a lot a house takes; what is left over is a parking place, and the narrowest of those */
const WIDEST = 9.2
const PARKING = 2.6
/** a car's bay under a house needs a share this wide */
const BAY_LEAST = 7
/** how far the eaves reach at the sides, where the next house is near */
const SIDE_EAVES = 0.42
/** the paved strip along the street, and the ground always left behind a house */
const STRIP = 0.7
const BEHIND = 1
/** a lot less deep than this has its house as near the street as its kind may stand */
const SHALLOW = 13
const BLOCKS = { thick: 0.12, high: 1.2 } as const
const BLINDS = [0.18, 0.31, 0.42, 0.58] as const
/** a small window's width and height */
const SMALL = [[0.6, 0.9], [0.75, 0.75], [0.4, 1.3], [1.5, 1.05]] as const

export const japanese: HouseBuilder = ({ w: lotW, d, seed, left, right, before }): NeighbourHouse => {
  const r = randomTools(seededRandom(seed))
  const kit = new Kit()
  const plants: HousePlant[] = []

  // the house's share of the lot, and beside it on a wide one the parking place
  // (a run is cut by adding up, so a lot of the widest can be a hair wider)
  const roomy = lotW > WIDEST + 1e-6
  const share = roomy ? Math.min(WIDEST, lotW - PARKING - BLOCKS.thick - 0.01) : lotW
  const parkRight = r.chance(0.5)
  const [s0, s1] = parkRight ? [-lotW / 2, -lotW / 2 + share] : [lotW / 2 - share, lotW / 2]
  const kind: Kind = r.pick(KINDS.filter((k) => k !== before?.front && k !== before?.earlier && (k !== 'bay' || share >= BAY_LEAST)))
  const wall = r.pick(WALLS.filter((p) => p !== before?.wall))
  const [other, roof, leaf] = [r.pick(ACCENTS), r.pick(ROOFS), r.pick(DOORS)]
  const frame: Paint = r.pick(['dark', 'trim'])
  const near = kind === 'bay' || kind === 'tall'
  const [closest, farthest] = near ? [0.85, 1.2] : [1.6, 2.6]
  const setback = d < SHALLOW ? closest : r.range(closest, farthest)
  const side = r.range(0.55, 0.75)
  const z1 = -setback
  const z0 = Math.max(z1 - r.range(8.5, 10.5), -d + BEHIND)
  const plan: Plan = { x0: s0 + side, x1: s1 - side, z0, z1 }
  const { x0, x1 } = plan
  const w = x1 - x0
  const deep = z1 - z0
  /** the door at the left end of the front, seen from the street, or at the right one */
  const doorLeft = r.chance(0.5)
  /** a stretch of the front from its door's end: where it starts from the left, `long` wide */
  const from = (u: number, long: number, l = w) => (doorLeft ? u : l - u - long)

  const blind = () => (r.chance(0.35) ? r.pick(BLINDS) : 0)
  const look = (more: Partial<WindowLook> = {}): WindowLook => ({ frame, sill: 'trim', cols: 2, rows: 1, bar: 0.05, blind: blind(), ...more })
  // a room at the front and one at the back of every floor
  const room = (floor: number, back = false) => floor * 2 + (back ? 1 : 0)
  const wide = (body: Body, face: 'front' | 'back', u: number, base: number, long: number, at: number, high = 1.95) => body.window(face, u, base + 0.12, long, high, at, look({ cols: long > 2.2 ? 4 : 2 }))
  /** small windows here and there along a side wall, `base` its floor */
  const small = (body: Body, face: 'left' | 'right', base: number, floor: number) => {
    const { l } = body.faces[face]
    for (let u = r.range(0.7, 1.4); u < l - 1.1; u += r.range(1.3, 2.6)) {
      const [ww, wh] = r.pick(SMALL)
      if (u + ww > l - 0.5) break
      const back = face === 'left' ? u + ww / 2 < l / 2 : u + ww / 2 > l / 2
      body.window(face, u, base + 2.05 - wh, ww, wh, room(floor, back), look({ cols: ww > 1 ? 2 : 1 }))
      u += ww
    }
  }
  const sides = (body: Body, base: number, floor: number) => {
    small(body, 'left', base, floor)
    small(body, 'right', base, floor)
  }
  /** `n` windows in a row on the front or the back */
  const row = (body: Body, face: 'front' | 'back', v: number, ww: number, wh: number, n: number, at: number) => {
    const { l } = body.faces[face]
    for (let i = 0; i < n; i += 1) body.window(face, (l * (i + 0.5)) / n - ww / 2, v, ww, wh, at, look())
  }
  const canopy = (x: number, z: number, long: number) => kit.box(x - long / 2, 2.38, z, x + long / 2, 2.48, z + 0.7, 'trim')
  /** the door's middle and the wall it is in; pots stand beside it, towards `potsWay` */
  let door = { x: 0, z: z1, half: 0.5 }
  const entrance = (body: Body, at: number, z: number, long = 1, wood = false) => {
    body.door('front', at, 0.17, long, 2.1, room(0), { leaf: wood ? 'wood' : leaf, frame: wood ? 'wood' : frame, panels: wood ? 2 : 1, glazed: wood })
    door = { x: x0 + at + long / 2, z, half: long / 2 }
    kit.steps(door.x, long + 0.3, z, 0.17, 'path')
  }
  /** an air conditioner on a side wall */
  const cooler = (x: number, z: number, y: number, way: 1 | -1) => {
    kit.box(Math.min(x, x + way * 0.3), y, z, Math.max(x, x + way * 0.3), y + 0.58, z + 0.8, 'trim')
    const at = x + way * 0.3
    kit.box(Math.min(at, at + way * 0.01), y + 0.1, z + 0.08, Math.max(at, at + way * 0.01), y + 0.48, z + 0.5, 'dark')
  }
  /** a gable's outline over a wall: its right corner, its ridge, its left one */
  const gable = (l: number, y: number, pitch: number): Spot[] => [[l, y], [l / 2, y + (l / 2) * tan(pitch)], [0, y]]
  const trim: Paint = 'trim'
  const paved: Rect[] = [{ x0: -lotW / 2, x1: lotW / 2, z0: near ? z1 : -STRIP, z1: 0 }]

  if (kind === 'balcony') {
    const eaves = 2 * STOREY
    const body = new Body(kit, plan, [0, eaves], wall)
    entrance(body, from(0.5, 1), z1)
    canopy(door.x, z1, 1.6)
    const bw = w - 2.6
    const bu = from(2.1, bw)
    const long = Math.min(2.6, bw - 0.5)
    for (const f of [0, 1]) wide(body, 'front', bu + (bw - long) / 2, f * STOREY + 0.05 * (1 - f), long, room(f))
    body.window('front', from(0.65, 0.65), STOREY + 1, 0.65, 0.95, room(1), look({ cols: 1 }))
    for (const f of [0, 1]) sides(body, f * STOREY, f)
    wide(body, 'back', w * 0.18, 0.05, Math.min(2.4, w * 0.4), room(0, true))
    row(body, 'back', STOREY + 0.9, 1.3, 1.1, 2, room(1, true))
    const pitch = r.range(20, 27)
    const axis = r.pick(['x', 'x', 'z'] as const)
    const level = axis === 'x'
    body.close(level ? { left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) } : { front: gable(w, eaves, pitch), back: gable(w, eaves, pitch) })
    kit.gableRoof(x0, x1, z0, z1, eaves, pitch, axis, { roof, trim, over: level ? 0.5 : SIDE_EAVES, verge: level ? [SIDE_EAVES, SIDE_EAVES] : [0.2, 0.35], course: 0.26 })
    const [a, b] = [x0 + bu, x0 + bu + bw]
    kit.balcony(a, b, z1, STOREY, 1.05, { deck: trim, bars: 'dark', solid: r.chance(0.5) ? other : undefined })
    // a pole for the washing, on two arms from the wall beside the window
    kit.box(a + 0.02, STOREY + 1.8, z1 + 0.5, b - 0.02, STOREY + 1.84, z1 + 0.54, 'dark')
    for (const x of [a + 0.1, b - 0.14]) kit.box(x, STOREY + 1.76, z1, x + 0.04, STOREY + 1.8, z1 + 0.6, 'dark')
    kit.shell(plan, eaves, axis, level ? (z0 + z1) / 2 : (x0 + x1) / 2, eaves + ((level ? deep : w) / 2) * tan(pitch), wall, roof)
  } else if (kind === 'bay') {
    // the upper floors over an open bay for the car, the rooms beside it and behind it
    const low = STOREY - 0.1
    const deck = 3 * STOREY - 0.4
    const up = 0.3
    const bayW = Math.min(3.1, w * 0.48)
    const back = Math.max(z1 - 5, z0 + 0.8)
    const [b0, b1] = doorLeft ? [x1 - bayW, x1] : [x0, x0 + bayW]
    const beside: Plan = doorLeft ? { x0, x1: b0, z0, z1 } : { x0: b1, x1, z0, z1 }
    const behind: Plan = { x0: b0, x1: b1, z0, z1: back }
    const upper = new Body(kit, plan, [low, deck + up], wall)
    const rooms = new Body(kit, beside, [0, low], other)
    const store = new Body(kit, behind, [0, low], other)
    const { l } = rooms.faces.front
    rooms.door('front', from(0.35, 1, l), 0.17, 1, 2.1, room(0), { leaf, frame, panels: 1 })
    door = { x: beside.x0 + from(0.35, 1, l) + 0.5, z: z1, half: 0.5 }
    kit.steps(door.x, 1.3, z1, 0.17, 'path')
    canopy(door.x, z1, 1.3)
    if (l > 2.6) rooms.window('front', from(l - 0.95, 0.45, l), 0.5, 0.45, 1.6, room(0), look({ cols: 1 }))
    small(rooms, doorLeft ? 'left' : 'right', 0, 0)
    wide(rooms, 'back', l * 0.2, 0.05, Math.min(1.8, l * 0.6), room(0, true))
    rooms.close()
    store.close({}, [doorLeft ? 'left' : 'right'])
    // the bay's ceiling, and the post at its open corner
    kit.solid.quad([b0, low, z1], [b1, low, z1], [b1, low, back], [b0, low, back], trim, [0, -1, 0])
    const post = doorLeft ? b1 - 0.22 : b0
    kit.box(post, 0, z1 - 0.3, post + 0.22, low, z1, wall)
    paved.push({ x0: b0, x1: b1, z0: back, z1 })
    upper.window('front', from(w - r.range(2.8, 3.2), 2.2), STOREY + 0.75, 2.2, 1.35, room(1), look())
    upper.window('front', from(0.85, 0.45), STOREY + 0.5, 0.45, 1.7, room(1), look({ cols: 1 }))
    upper.window('front', from(w - r.range(2.2, 2.9), 1.5), 2 * STOREY + 0.75, 1.5, 1.05, room(2), look())
    upper.window('front', from(0.8, 0.9), 2 * STOREY + 0.8, 0.9, 0.9, room(2), look({ cols: 1 }))
    for (const f of [1, 2]) {
      sides(upper, f * STOREY, f)
      row(upper, 'back', f * STOREY + 0.8, 1.3, 1.1, 2, room(f, true))
    }
    upper.close()
    kit.flatRoof(plan, deck, up, { roof, wall, trim })
    kit.hullBox(plan, low, deck + up, deck + up, wall, roof)
    kit.hullBox(beside, 0, low, low, other, other)
    kit.hullBox(behind, 0, low, low, other, other)
  } else if (kind === 'step') {
    // a low front room, and the house set back behind it under one slope
    const mz = z1 - Math.min(r.range(1.6, 2.4), deep * 0.3)
    const front = w * r.range(0.5, 0.56)
    const f0 = from(w - front, front)
    const main: Plan = { x0, x1, z0, z1: mz }
    const low: Plan = { x0: x0 + f0, x1: x0 + f0 + front, z0: mz, z1 }
    const eaves = 2 * STOREY
    const body = new Body(kit, main, [0, eaves], wall)
    const parlour = new Body(kit, low, [0, STOREY + 0.12], other)
    wide(parlour, 'front', 0.45, 0.05, front - 0.9, room(0))
    parlour.close({}, ['back'])
    kit.flatRoof(low, STOREY, 0.12, { roof, wall: other, trim, against: true })
    entrance(body, from(0.45, 1), mz)
    canopy(door.x, mz, 1.3)
    body.window('front', f0 + 0.5, STOREY + 0.35, front - 1, 1.75, room(1), look())
    body.window('front', from(0.65, 0.6), STOREY + 0.9, 0.6, 1.1, room(1), look({ cols: 1 }))
    for (const f of [0, 1]) sides(body, f * STOREY, f)
    wide(body, 'back', w * 0.2, 0.05, Math.min(2.4, w * 0.4), room(0, true))
    row(body, 'back', STOREY + 0.9, 1.3, 1.1, 2, room(1, true))
    const pitch = r.range(9, 14)
    const long = mz - z0
    const high = eaves + long * tan(pitch)
    body.close({ left: [[long, eaves], [0, high]], right: [[long, high], [0, eaves]], back: [[w, high], [0, high]] })
    kit.shedRoof(main, eaves, pitch, { roof, trim, front: 0.45, side: 0.25, back: 0.2 })
    kit.hullBox(main, 0, eaves, high, wall, roof)
    kit.hullBox(low, 0, STOREY + 0.12, STOREY + 0.12, other, roof)
  } else if (kind === 'skirt') {
    // the older kind: tiles round the lower floor's head, and a hipped roof over the smaller upper one
    const inset = 0.7
    const inner: Plan = { x0: x0 + inset, x1: x1 - inset, z0: z0 + inset, z1: z1 - inset }
    const [low, eaves] = [STOREY + 0.1, 2 * STOREY + 0.1]
    const body = new Body(kit, plan, [0, low], wall)
    const upper = new Body(kit, inner, [STOREY, eaves], other)
    entrance(body, from(0.5, 1.6), z1, 1.6, true)
    wide(body, 'front', from(2.7, w - 3.3), 0.05, w - 3.3, room(0), 1.8)
    row(upper, 'front', STOREY + 1.15, 1.5, 1.05, w > 6.6 ? 2 : 1, room(1))
    sides(body, 0, 0)
    sides(upper, STOREY + 0.1, 1)
    wide(body, 'back', w * 0.2, 0.05, Math.min(2.4, w * 0.4), room(0, true), 1.8)
    row(upper, 'back', STOREY + 1.15, 1.2, 1.05, w > 6.6 ? 2 : 1, room(1, true))
    body.close()
    upper.close()
    kit.skirt(plan, inner, STOREY - 0.1, 24, { roof, trim, over: SIDE_EAVES, course: 0.26 })
    kit.hipRoof(inner, eaves, 25, { roof, trim, over: 0.6, course: 0.26 })
    kit.hullBox(plan, 0, low, low, wall, roof)
    kit.hullBox(inner, STOREY, eaves, eaves, other, roof)
  } else {
    // three narrow storeys, their gable to the street
    const eaves = 3 * STOREY
    const body = new Body(kit, plan, [0, eaves], wall)
    entrance(body, from(0.45, 1), z1)
    body.window('front', from(w - 1.95, 1.4), 0.9, 1.4, 1.2, room(0), look())
    const long = w * 0.45
    // the balconies are over the door
    const deck = from(0.35, long + 0.5)
    for (const f of [1, 2]) {
      wide(body, 'front', deck + 0.25, f * STOREY, long, room(f))
      body.window('front', from(w - 1.25, 0.6), f * STOREY + 0.8, 0.6, 1.2, room(f), look({ cols: 1 }))
      kit.balcony(x0 + deck, x0 + deck + long + 0.5, z1, f * STOREY, 0.75, { deck: trim, bars: 'dark' })
    }
    for (const f of [0, 1, 2]) sides(body, f * STOREY, f)
    wide(body, 'back', w * 0.2, 0.05, Math.min(2, w * 0.4), room(0, true))
    for (const f of [1, 2]) row(body, 'back', f * STOREY + 0.9, 1.1, 1.1, 2, room(f, true))
    const pitch = r.range(22, 30)
    body.close({ front: gable(w, eaves, pitch), back: gable(w, eaves, pitch) })
    kit.gableRoof(x0, x1, z0, z1, eaves, pitch, 'z', { roof, trim, over: 0.3, verge: [0.15, 0.25], course: 0.26 })
    kit.shell(plan, eaves, 'z', (x0 + x1) / 2, eaves + (w / 2) * tan(pitch), wall, roof)
  }

  // the one on the ground stands against rooms, not in the car's way
  if (kind === 'bay' && doorLeft) cooler(x0, z0 + 1.2, 0.08, -1)
  else cooler(x1, z0 + 1.2, 0.08, 1)
  // none on the upper floor of the older kind, whose walls stand back over the tiles
  if (kind === 'bay' && doorLeft) cooler(x1, z0 + 0.6, STOREY + 0.08, 1)
  else if (kind !== 'skirt') cooler(x0, z0 + 0.6, STOREY + 0.08, -1)

  // before the house: the low wall with its opening at the door, a shrub, and the way to the door
  if (!near) {
    const gate = [door.x - door.half - 0.45, door.x + door.half + 0.45] as const
    // with its cap lower than the walls at the sides, which it runs into
    const high = r.range(0.7, 1.1)
    const [f0, f1] = [s0 + (left === 'ours' ? 0.01 : 0), s1 - (right === 'ours' ? 0.01 : 0)]
    for (const [a, b] of [[f0, gate[0]], [gate[1], f1]] as const) {
      if (b - a < 0.3) continue
      kit.box(a, 0, -0.2, b, high, -0.06, other)
      kit.box(a + 0.01, high, -0.22, b - 0.01, high + 0.05, -0.04, trim)
    }
    if (r.chance(0.7)) plants.push({ kind: 'front-shrub', x: doorLeft ? s1 - 0.95 : s0 + 0.95, y: 0, z: -0.86 })
    paved.push({ x0: gate[0] + 0.3, x1: gate[1] - 0.3, z0: door.z, z1: -STRIP })
  }
  // a pot beside the door's step, on its outer side
  const outer = doorLeft ? -1 : 1
  if (r.chance(0.6)) {
    const [px, pz] = [door.x + outer * (door.half + 0.34), door.z + 0.3]
    kit.post(px, pz, 0, 0.3, 0.12, 'roof0', 0.15)
    plants.push({ kind: 'pot', x: px, y: 0.27, z: pz })
  }

  // the lot's walls, each on its own lot, the garden behind the house, and the parking place
  const [g0, g1] = [-lotW / 2 + (left === 'ours' ? 0.01 : 0), lotW / 2 - (right === 'ours' ? 0.01 : 0)]
  const { thick, high } = BLOCKS
  const end = near ? z1 - 0.6 : -0.2
  kit.box(g0, 0, -d, g1, high, -d + thick, 'accent1')
  kit.box(g0, 0, -d + thick, g0 + thick, high, end, 'accent1')
  if (right !== 'house') kit.box(g1 - thick, 0, -d + thick, g1, high, end, 'accent1')
  const garden = d + z0
  const shedLeft = r.chance(0.5)
  const shed = garden > 4 && r.chance(0.5)
  if (shed) {
    const a = shedLeft ? g0 + 0.3 : g1 - 2.1
    kit.box(a, 0, -d + 0.3, a + 1.8, 1.95, -d + 1.2, other)
    kit.box(a - 0.06, 1.95, -d + 0.24, a + 1.86, 2.02, -d + 1.3, roof)
    kit.box(a + 0.86, 0.1, -d + 1.2, a + 0.9, 1.85, -d + 1.22, 'dark')
  }
  let tree: HousePlant | null = null
  if (garden > 4.4 && r.chance(0.65)) {
    const [a, b] = [g0 + 1.6 + (shed && shedLeft ? 1.9 : 0), g1 - 1.6 - (shed && !shedLeft ? 1.9 : 0)]
    tree = { kind: 'garden-tree', x: r.range(a, b), y: 0, z: r.range(-d + 1.7, z0 - 1.7) }
    plants.push(tree)
  }
  const [far, close] = [-d + (shed ? 2.2 : 1), z0 - 0.9]
  // a garden without a tree has a shrub or two; the side they start on is as they come
  const beds = close < far ? 0 : r.pick(tree ? [0, 1, 1, 2] : [1, 2, 2])
  const [first, second] = r.chance(0.5) ? [g0 + 0.95, g1 - 0.95] : [g1 - 0.95, g0 + 0.95]
  for (let i = 0; i < beds; i += 1) {
    const shrub: HousePlant = { kind: 'shrub', x: i === 0 ? first : second, y: 0, z: r.range(far, close) }
    if (!tree || Math.hypot(tree.x - shrub.x, tree.z - shrub.z) > 1) plants.push(shrub)
  }
  if (roomy) {
    const park: Rect = { x0: parkRight ? s1 : g0 + thick, x1: parkRight ? g1 - thick : s0, z0: Math.max(-5.5, -d + 1), z1: paved[0].z0 }
    paved.push(park)
  }
  return { worn: { front: kind, wall, earlier: before?.front }, solid: kit.solid, glass: kit.glass, hull: kit.hull, plants, paved }
}

/** The widths of the lots that fill a run (rule 22). */
export const tightWidths = (run: number, random: () => number): number[] => (run < 12.4 ? [run] : lotWidths(run, random, { least: 7, most: WIDEST, about: [7.6, 8.4], spread: 1.1 }))
