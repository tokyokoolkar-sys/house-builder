// v53 (SPEC v53 rules 14 to 18): one house of the packed Dutch row: narrow and tall, wall to wall with the next, its door
// up a few steps, under a gable of its own or a cornice, with a walled garden behind.
import { randomTools, seededRandom, type Random } from '../../../core/random'
import { Body, coursesIn, Kit, SIDES, tan, type Spot, type WindowLook } from './kit'
import type { HouseBuilder, HousePlant, NeighbourHouse, Rect } from './neighbour'
import { DOORS, ROOFS, WALLS } from './paints'

/** the paved strip between the sidewalk and the fronts */
export const STRIP = 1.25
const DEEPEST = 11
/** what is always left free behind a house: its back door's steps */
const BEHIND = 1.5
/** how far an end wall stands inside its lot: beside a road for its sills, beside our lot so the two never share a plane */
const INSET = { house: 0, open: 0, ours: 0.01, road: 0.12 } as const
const STOREYS = [3.5, 3.2, 2.8] as const
const FRONTS = ['step', 'neck', 'bell', 'spout', 'cornice', 'cornice'] as const
type Front = (typeof FRONTS)[number]
/** how far a blind is down: never just at a bar, a half or a third of the way */
const BLINDS = [0.18, 0.26, 0.42, 0.58] as const
/** how thick a gable stands where it goes on over the roof */
const GABLE = 0.32
const GARDEN_WALL = { thick: 0.2, high: 1.6 } as const

/** A gable's edge from its right foot to its left one, up from the eaves; and how high its neck or its slopes end. */
function gable(kind: Exclude<Front, 'cornice'>, w: number, r: Random): { edge: Spot[]; rise: number } {
  const c = w / 2
  const right: Spot[] = []
  const both = (top: readonly Spot[] = []): Spot[] => [...right, ...top, ...[...right].reverse().map(([u, y]): Spot => [w - u, y])]
  if (kind === 'step') {
    const n = r.pick([4, 5])
    const rise = c * tan(56)
    const [du, dv] = [(c - 0.475) / n, rise / n]
    right.push([w, 0])
    for (let i = 0; i < n; i += 1) right.push([w - i * du, (i + 1) * dv], [w - (i + 1) * du, (i + 1) * dv])
    right.push([c + 0.475, rise + 0.55])
    return { edge: both(), rise }
  }
  if (kind === 'neck') {
    const half = Math.min(2.5, w * 0.44) / 2
    const rise = r.range(2.7, 3.3)
    right.push([w, 0], [w, 0.35])
    for (let i = 0; i <= 7; i += 1) {
      const a = (i / 7) * (Math.PI / 2)
      // a claw piece, hollow but never under the roof behind it
      right.push([w - 0.12 - (c - half - 0.12) * Math.sin(a), 0.35 + 1.5 * (0.5 * (1 - Math.cos(a)) + 0.5 * Math.sin(a))])
    }
    right.push([c + half, rise], [c + half + 0.12, rise], [c + half + 0.12, rise + 0.16])
    return { edge: both([[c, rise + 0.75]]), rise }
  }
  if (kind === 'bell') {
    const half = Math.min(1.9, w * 0.36) / 2
    const rise = r.range(2.6, 3.2)
    right.push([w, 0], [w, 0.25])
    for (let i = 1; i <= 9; i += 1) {
      const k = i / 9
      right.push([w - (c - half) * k ** 0.7, 0.25 + rise * 0.86 * (0.4 * k + 0.6 * k * k * (3 - 2 * k))])
    }
    for (let i = 1; i <= 4; i += 1) {
      const a = (i / 5) * (Math.PI / 2)
      right.push([c + half * Math.cos(a), 0.25 + rise * 0.86 + 0.45 * Math.sin(a)])
    }
    return { edge: both(), rise }
  }
  const rise = c * tan(52) * 0.86
  right.push([w, 0], [w, 0.2], [c + 0.35, 0.2 + rise], [c + 0.35, rise + 0.8])
  return { edge: both(), rise }
}

/** The steepest roof, as a slope, that stays hidden behind a gable's edge. */
export function roofUnder(edge: readonly Spot[], w: number): number {
  let t = 1.4
  for (let i = 0; i + 1 < edge.length; i += 1) {
    for (let k = 0; k <= 4; k += 1) {
      const u = edge[i][0] + ((edge[i + 1][0] - edge[i][0]) * k) / 4
      const y = edge[i][1] + ((edge[i + 1][1] - edge[i][1]) * k) / 4
      const across = Math.min(u, w - u)
      if (across > 0.15) t = Math.min(t, (y - 0.17) / across)
    }
  }
  return t
}

export const dutch: HouseBuilder = ({ w: lotW, d, seed, left, right, before }): NeighbourHouse => {
  const r = randomTools(seededRandom(seed))
  const kit = new Kit()
  const plants: HousePlant[] = []
  const front: Front = r.pick(FRONTS.filter((f) => f !== before?.front))
  const wall = r.pick(WALLS.filter((p) => p !== before?.wall))
  const [x0, x1] = [-lotW / 2 + INSET[left], lotW / 2 - INSET[right]]
  const w = x1 - x0
  const mid = (x0 + x1) / 2
  const z1 = -STRIP
  const z0 = z1 - Math.min(DEEPEST, d - STRIP - BEHIND)
  const deep = z1 - z0

  const bays = w < 4.9 ? 2 : 3
  const plinth = r.pick([0.35, 0.55, 0.9])
  const storeys = w < 4.9 ? r.pick([2, 3]) : r.pick([2, 3, 3, 3])
  const floors = STOREYS.slice(0, storeys).map((_, f) => plinth + STOREYS.slice(0, f).reduce((sum, h) => sum + h, 0))
  const eaves = floors[storeys - 1] + STOREYS[storeys - 1] + 0.25
  // a room at the front and one at the back of every floor, the hall, and what is under the roof
  const [hall, attic, extra] = [2 * storeys, 2 * storeys + 1, 2 * storeys + 2]

  const body = new Body(kit, { x0, x1, z0, z1 }, [0, eaves], wall)
  const { front: face } = body.faces
  const wide = Math.min(1.2, w / bays - 0.42)
  const doorAt = r.chance(0.5) ? 0 : bays - 1
  const bay = (i: number) => (w * (i + 0.5)) / bays
  const rise = r.chance(0.4) ? 0.12 : 0
  const look: WindowLook = { frame: 'trim', cols: 2, sill: 'trim', rise, head: rise === 0 && r.chance(0.6) ? 'trim' : undefined }
  const blind = () => (r.chance(0.35) ? r.pick(BLINDS) : 0)
  const high = [2.2, 2.05, 1.6]
  const sill = [0.6, 0.5, 0.5]
  const windowAt = (side: 'front' | 'back' | 'left' | 'right', middle: number, f: number, room: number, width = wide) =>
    body.window(side, middle - width / 2, floors[f] + sill[f], width, high[f], room, { ...look, rows: f === 2 ? 2 : 3, blind: blind() })

  // the front: a door at one end, a window in every other bay
  const doorLook = { leaf: r.pick(DOORS), frame: 'trim', light: 0.55, rise, panels: 3 } as const
  body.door('front', bay(doorAt) - 0.55, plinth, 1.1, 2.25, hall, doorLook)
  for (let f = 0; f < storeys; f += 1) for (let i = 0; i < bays; i += 1) if (f > 0 || i !== doorAt) windowAt('front', bay(i), f, 2 * f)
  if (plinth > 0.4) kit.boxOn(face, doorAt === 0 ? bay(0) + 0.55 : 0, doorAt === 0 ? w : bay(bays - 1) - 0.55, 0, plinth, 0, 0.05, 'roof0')
  if (r.chance(0.45)) kit.boxOn(face, 0, w, floors[1] - 0.12, floors[1] + 0.06, 0, 0.07, 'trim')

  // the back, and on some houses a low room behind it
  const garden = d + z0
  const roomDeep = garden > 6.2 && r.chance(0.55) ? r.range(2.4, 3.2) : 0
  const roomAt = r.chance(0.5) ? 0 : 1
  const roomWide = w * r.range(0.5, 0.58)
  // along the back wall, left to right seen from the garden: what the low room leaves of it
  const [free0, free1] = roomDeep === 0 ? [0, w] : roomAt === 0 ? [roomWide, w] : [0, w - roomWide]
  const doorway = roomDeep === 0 ? free0 + (free1 - free0) * 0.28 : (free0 + free1) / 2
  body.door('back', doorway - 0.45, plinth, 0.9, 2.15, 1, { leaf: doorLook.leaf, frame: 'trim', panels: 2, glazed: true })
  const stepsEnd = kit.steps(x1 - doorway, 1.1, z0, plinth, 'path', 0.24, -1)
  if (roomDeep === 0) windowAt('back', w * 0.7, 0, 1, Math.min(1.5, w * 0.3))
  for (let f = 1; f < storeys; f += 1) for (const at of [0.27, 0.73]) windowAt('back', w * at, f, 2 * f + 1, Math.min(1.1, w * 0.24))
  if (roomDeep > 0) {
    const [rx0, rx1] = roomAt === 0 ? [x1 - roomWide, x1] : [x0, x0 + roomWide]
    // its own side stands 1 cm in, or it would lie in one plane with the wall it runs on from
    const plan: Rect = { x0: rx0 + 0.01, x1: rx1 - 0.01, z0: z0 - roomDeep, z1: z0 }
    const top = plinth + 2.9
    const low = new Body(kit, plan, [0, top], wall)
    const span = plan.x1 - plan.x0
    low.window('back', span * 0.14, plinth + 0.12, span * 0.72, 2.3, extra, { frame: 'trim', cols: 3, rows: 1, sill: 'trim' })
    low.close({}, ['front'])
    kit.box(plan.x0, top, plan.z0, plan.x1, top + 0.14, plan.z1, 'trim')
  }

  // an end wall beside a road has windows, front rooms and back rooms alike
  for (const side of ['left', 'right'] as const) {
    if ((side === 'left' ? left : right) !== 'road') continue
    for (const [back, room] of [[2.1, 0], [deep - 2.6, 1]] as const) {
      const at = side === 'left' ? deep - back : back
      for (let f = 0; f < storeys; f += 1) windowAt(side, at, f, 2 * f + room, 1.05)
    }
  }

  const roof = r.pick(ROOFS)
  if (front === 'cornice') {
    const t = tan(48)
    const [zr, foot] = [z1 - 4.2, eaves + 0.1]
    const ridge = foot + 4.2 * t
    body.close({ left: [[deep, eaves], [deep, foot], [zr - z0, ridge], [0, eaves]], right: [[deep, eaves], [z1 - zr, ridge], [0, foot], [0, eaves]] })
    kit.boxOn(face, 0, w, eaves - 0.55, eaves - 0.1, 0, 0.06, 'trim')
    kit.boxOn(face, 0, w, eaves - 0.1, eaves + 0.08, 0, 0.32, 'trim')
    kit.boxOn(face, 0, w, eaves + 0.08, eaves + 0.2, 0, 0.4, 'trim')
    const blocks = Math.round(w / 0.85)
    for (let i = 0; i <= blocks; i += 1) {
      const u = 0.1 + ((w - 0.32) * i) / blocks
      kit.boxOn(face, u, u + 0.12, eaves - 0.42, eaves - 0.1, 0.06, 0.24, 'trim')
    }
    kit.slope([x0, foot, z1], [x1, foot, z1], [x1, ridge, zr], [x0, ridge, zr], roof, 'trim')
    kit.slope([x0, eaves, z0], [x1, eaves, z0], [x1, ridge, zr], [x0, ridge, zr], roof, 'trim', 0.45)
    const dormers = w > 5.6 && r.chance(0.6) ? 2 : 1
    const gabled = r.chance(0.5)
    for (let i = 0; i < dormers; i += 1) {
      const x = dormers === 1 ? mid : mid + (i - 0.5) * w * 0.46
      kit.dormer(x, z1 - 0.75, 1.35, 1.65, zr, ridge, t, attic, { wall, roof, trim: 'trim', gabled, window: { frame: 'trim', cols: 2, blind: blind() } })
    }
    kit.chimney(x0 + 0.5, zr, ridge - 1, ridge + 1.1, 0.6, 0.9, wall)
    kit.shell({ x0, x1, z0, z1 }, eaves, 'x', zr, ridge, wall, roof)
  } else {
    const { edge, rise: neck } = gable(front, w, r)
    const t = roofUnder(edge, w)
    const ridge = eaves + (w / 2) * t
    const over = edge.map(([u, y]): Spot => [u, eaves + y])
    const aw = front === 'step' || front === 'spout' ? 1.05 : 0.95
    body.window('front', w / 2 - aw / 2, eaves + 0.45, aw, 1.35, attic, { frame: 'trim', cols: 2, sill: 'trim', rise: front === 'bell' ? 0.12 : 0 })
    // the first and last spots stand on the eaves, where the wall's own corners are
    body.close({ front: over, back: [[w, eaves], [w / 2, ridge], [0, eaves]] })
    kit.parapet(face, over, eaves, GABLE, wall)
    kit.gableRoof(x0, x1, z0, z1 - GABLE, eaves, (Math.atan(t) * 180) / Math.PI, 'z', { roof, trim: 'trim', over: 0, verge: [0, 0], thick: 0.1, gutter: false })
    // a coping on every edge that lies flat
    for (let i = 0; i + 1 < over.length; i += 1) {
      const [a, b] = [over[i], over[i + 1]]
      if (Math.abs(a[1] - b[1]) < 1e-6 && a[0] - b[0] > 0.1) kit.boxOn(face, Math.max(0, b[0] - 0.05), Math.min(w, a[0] + 0.05), a[1], a[1] + 0.09, -GABLE - 0.04, 0.06, 'trim', SIDES.free)
    }
    if (front === 'neck') {
      const half = Math.min(2.5, w * 0.44) / 2 + 0.16
      kit.boxOn(face, w / 2 - half, w / 2 + half, eaves + neck - 0.42, eaves + neck - 0.24, 0, 0.1, 'trim', SIDES.free)
    } else kit.boxOn(face, w / 2 - 0.05, w / 2 + 0.05, eaves + 2.02, eaves + 2.14, 0, 0.75, 'dark')
    // its sides stand halfway up a course, so none lies in one plane with a course's edge
    const course = w / 2 / coursesIn(Math.hypot(w / 2, ridge - eaves))
    const wideOf = course * Math.max(1, Math.round(0.6 / course))
    kit.chimney(x1 - course * (Math.round((w * 0.26) / course) + 0.5) - wideOf / 2, z1 - Math.min(5, deep - 1), eaves, ridge + 1, wideOf, 0.8, wall)
    kit.shell({ x0, x1, z0, z1 }, eaves, 'z', mid, ridge, wall, roof)
  }

  // the steps up to the door, their rails, and a tub of green on some
  const dx = x0 + bay(doorAt)
  kit.box(dx - 0.75, 0, z1, dx + 0.75, plinth - 0.02, z1 + 0.35, 'path')
  const going = Math.min(0.28, (STRIP - 0.4) / Math.max(1, Math.round((plinth - 0.17) / 0.17)))
  if (plinth > 0.3) kit.steps(dx, 1.5, z1 + 0.35, plinth - 0.17, 'path', going)
  if (plinth > 0.6) for (const s of [-1, 1]) kit.rail([dx + s * 0.72, z1 + 0.33], [dx + s * 0.72, z1 + 0.03], plinth - 0.02, 0.9, 'dark')
  if (r.chance(0.5)) {
    const tx = doorAt === 0 ? x1 - 0.55 : x0 + 0.55
    kit.box(tx - 0.3, 0, z1 + 0.1, tx + 0.3, 0.5, z1 + 0.65, 'roof0')
    plants.push({ kind: 'tub-shrub', x: tx, y: 0.48, z: z1 + 0.375 })
  }

  // the garden: its walls, each on its own lot, and what grows in it
  const [gx0, gx1] = [-lotW / 2 + (left === 'ours' ? INSET.ours : 0), lotW / 2 - (right === 'ours' ? INSET.ours : 0)]
  const { thick, high: up } = GARDEN_WALL
  kit.box(gx0, 0, -d, gx1, up, -d + thick, 'accent1')
  kit.box(gx0, 0, -d + thick, gx0 + thick, up, z0, 'accent1')
  if (right !== 'house') kit.box(gx1 - thick, 0, -d + thick, gx1, up, z0, 'accent1')
  const back = z0 - roomDeep
  if (back + d > 4.4 && r.chance(0.6)) plants.push({ kind: 'garden-tree', x: mid + r.range(-1, 1) * Math.max(0, w / 2 - 1.7), y: 0, z: r.range(-d + 1.7, back - 1.7) })
  // a shrub is 1.4 m across: clear of the walls, the low room and the steps, or not there at all
  const [far, near] = [-d + 1, Math.min(back - 1.6, stepsEnd - 0.75)]
  const beds = near < far ? 0 : r.pick([0, 1, 2, 2])
  for (let i = 0; i < beds; i += 1) plants.push({ kind: 'shrub', x: i === 0 ? gx0 + 0.95 : gx1 - 0.95, y: 0, z: r.range(far, near) })

  const paved: Rect[] = [{ x0: -lotW / 2, x1: lotW / 2, z0: z1, z1: 0 }]
  for (const [side, x] of [[left, -lotW / 2], [right, lotW / 2 - INSET.road]] as const) if (side === 'road') paved.push({ x0: x, x1: x + INSET.road, z0, z1 })
  return { worn: { front, wall }, solid: kit.solid, glass: kit.glass, hull: kit.hull, plants, paved }
}

const [NARROWEST, WIDEST] = [4.4, 6.6]

/** The widths of the houses that fill a run exactly, end to end; in a run of 8 to 8.8 m each has half of it. */
export function rowWidths(run: number, random: () => number): number[] {
  const fewest = Math.ceil(run / WIDEST - 1e-9)
  const most = Math.max(fewest, Math.floor(run / NARROWEST + 1e-9))
  const count = Math.min(most, Math.max(fewest, Math.round(run / (5.2 + random() * 0.6))))
  const mean = run / count
  // each its own way off the mean, together back on it, and none past the narrowest or the widest
  const ways = Array.from({ length: count }, random)
  const middle = ways.reduce((sum, v) => sum + v, 0) / count
  const farthest = Math.max(1e-9, ...ways.map((v) => Math.abs(v - middle)))
  const reach = Math.max(0, Math.min(1.1, mean - NARROWEST, WIDEST - mean))
  return ways.map((v) => mean + ((v - middle) / farthest) * reach)
}
