// v53 (SPEC v53 rules 28 to 34): one house of the American suburb: standing free on a wide lawn, of five kinds, with a garage
// at the end of its drive, trees on the grass and a garden behind.
import { randomTools, seededRandom } from '../../../core/random'
import { Body, coursesIn, GUTTER, Kit, tan, type Plan, type Side, type Spot, type WindowLook } from './kit'
import { lotWidths } from './lotWidths'
import { LAWN_TREE, TALL_TREE, type HouseBuilder, type HousePlant, type NeighbourHouse, type Rect } from './neighbour'
import { ACCENTS, DOORS, ROOFS, WALLS, type Paint } from './paints'
import { band, bayMiddle, bracket, fence, garageDoor, mailbox, porch, SHUTTER, shutters, type PorchLook, type PorchPlan } from './suburbParts'

const STOREY = 2.75
const FLOOR = 0.45
const KINDS = ['colonial', 'ranch', 'cape', 'craftsman', 'farmhouse'] as const
type Kind = (typeof KINDS)[number]
/** those that are nothing without their porch, and how far back a house must stand to have one */
const PORCHED: readonly Kind[] = ['craftsman', 'farmhouse']
const PORCH_LEAST = 4.8
/** a front is at least this far from the street, and at least so much ground is behind the house */
const NEAREST = 2.5
const BEHIND = 1.5
/** how high the walls go up where the porch's roof runs up into the house's, whose own eaves stay over the porch's ceiling */
const OVER_PORCH = 2.97
/** how wide each kind is without its garage, and how deep */
const WIDE: Record<Exclude<Kind, 'ranch'>, readonly [number, number]> = { colonial: [9.2, 11], cape: [8.6, 10.4], craftsman: [7.8, 9], farmhouse: [8.8, 10.6] }
const DEEP: Record<Kind, readonly [number, number]> = { colonial: [7.4, 8.4], ranch: [7.6, 8.6], cape: [7.4, 8.4], craftsman: [8.6, 9.8], farmhouse: [7, 7.8] }
/** a garage for one car and for two, how deep it is, and where its walls end */
const GARAGE = { one: 3.7, two: 5.8, deep: 6.2, eaves: 2.6, pitch: 28 } as const
const BLINDS = [0.18, 0.31, 0.42, 0.58] as const
const TRIM: Paint = 'trim'

/** a gable's outline over a wall: its right corner, its ridge, its left one */
const gable = (l: number, y: number, pitch: number): Spot[] => [[l, y], [l / 2, y + (l / 2) * tan(pitch)], [0, y]]
const upTo = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const apart = (a: Rect, b: Rect, gap = 0) => a.x1 + gap <= b.x0 || b.x1 + gap <= a.x0 || a.z1 + gap <= b.z0 || b.z1 + gap <= a.z0

/** How far behind the front a dormer stands so that its face is halfway up a course of the roof, `back` or a little more. */
function onCourse(back: number, run: number, over: number, t: number): number {
  const step = (run + over) / coursesIn((run + over) * Math.hypot(1, t))
  return (Math.ceil((back + over) / step) + 0.5) * step - over
}

export const suburb: HouseBuilder = ({ w: lotW, d, seed, before }): NeighbourHouse => {
  const r = randomTools(seededRandom(seed))
  const kit = new Kit()
  const plants: HousePlant[] = []
  const paved: Rect[] = []

  // where it stands: a deep lot has a deep lawn; a shallow one gives up lawn first, then depth of house
  const setback = Math.max(NEAREST, Math.min(9, d * 0.34 + r.range(-0.4, 1), d - BEHIND - 7))
  const kind: Kind = r.pick(KINDS.filter((k) => k !== before?.front && k !== before?.earlier && (setback >= PORCH_LEAST || !PORCHED.includes(k))))
  const wall = r.pick(WALLS.filter((p) => p !== before?.wall))
  const [other, roof, leaf] = [r.pick(ACCENTS), r.pick(ROOFS), r.pick(DOORS)]
  const z1 = -setback
  const z0 = z1 - Math.min(r.range(...DEEP[kind]), d - setback - BEHIND)
  const deep = z1 - z0
  const middle = (z0 + z1) / 2

  // how wide: the house, and at one end its garage, for two cars where there is room
  const yard = lotW < 14 ? 0.95 : 1.25
  const room = lotW - 2 * yard
  const ranch = kind === 'ranch'
  const long = Math.min(room, r.range(14.5, 17.5))
  const beside = room >= GARAGE.two + 8.6 && r.chance(0.75) ? GARAGE.two : room >= GARAGE.one + 6.6 ? GARAGE.one : 0
  // on a deep lot it may stand behind the house instead, at the end of a longer drive
  const away = beside > 0 && PORCHED.includes(kind) && d + z0 >= 7.4 && r.chance(0.6)
  const gw = ranch ? (long >= 13.4 && deep >= 7 ? 6 : long >= 10.3 ? 3.9 : 0) : away ? GARAGE.one : beside
  const w = kind === 'ranch' ? long - gw : Math.min(room - gw, r.range(...WIDE[kind]))
  const start = -(w + gw) / 2 + r.range(-0.5, 0.5) * (room - w - gw)
  const gRight = r.chance(0.5)
  const m0 = gRight ? start : start + gw
  const m1 = m0 + w
  const [g0, g1] = gRight ? [m1, m1 + gw] : [start, start + gw]
  const plan: Plan = ranch ? { x0: Math.min(m0, g0), x1: Math.max(m1, g1), z0, z1 } : { x0: m0, x1: m1, z0, z1 }
  const whole = plan.x1 - plan.x0
  /** a stretch of the front measured from the garage's end, as one measured from the left */
  const from = (u: number, wide: number) => (gRight ? w - u - wide : u)

  // a room at the front and one at the back of every floor, and the attic
  const roomAt = (floor: number, back = false) => floor * 2 + (back ? 1 : 0)
  const ATTIC = 4
  const CARS = 6
  const blind = () => (r.chance(0.35) ? r.pick(BLINDS) : 0)
  const look = (more: Partial<WindowLook> = {}): WindowLook => ({ frame: TRIM, sill: TRIM, head: TRIM, cols: 2, rows: 2, blind: blind(), ...more })
  const shut = r.chance(0.65)
  /** a sash window by its middle, `base` its floor; with shutters where a bay `bay` wide has room for them */
  const sash = (body: Body, side: Side, at: number, base: number, wide: number, high: number, floor: number, bay = 0) => {
    const u = at - wide / 2
    body.window(side, u, base + 0.75, wide, high, floor, look({ cols: wide > 1.5 ? 3 : 2 }))
    if (shut && bay > wide + 2 * SHUTTER + 0.5) shutters(kit, body.faces[side], u, base + 0.75, wide, high, leaf)
  }

  // the garage beside the house: before its front on some, else a step behind it
  const forward = kind === 'colonial' && !away && gw > 0 && setback >= NEAREST + 0.5 && r.chance(0.5)
  const gz1 = forward ? z1 + Math.min(r.range(0.5, 1.4), setback - NEAREST) : away ? -d + 0.8 + GARAGE.deep : z1 - r.range(0.9, 1.6)
  // its back never nearly in line with the house's, where the edges of the two roofs would lie in one plane
  const back0 = Math.max(gz1 - GARAGE.deep, -d + 0.8)
  const gz0 = !away && Math.abs(back0 - z0) < 0.6 ? z0 + 0.6 : back0
  // one that comes forward has no eaves over the window beside it
  const axis = kind === 'craftsman' || away ? 'z' : forward ? 'x' : r.pick(['x', 'z'] as const)
  const attached = gw > 0 && !ranch && !away
  /** how high the garage's roof stands against the house's side wall */
  const against = (z: number): number => {
    if (!attached || z < gz0 - 0.9 || z > gz1 + 0.9) return 0
    return GARAGE.eaves + 0.25 + (axis === 'x' ? Math.max(0, (gz1 - gz0) / 2 - Math.abs(z - (gz0 + gz1) / 2)) * tan(GARAGE.pitch) : 0)
  }
  /** what a car drives up to: the door's middle, how wide it is, and where it stands */
  let door: { x: number; w: number; z: number } | null = null
  const footprints: Rect[] = [{ x0: plan.x0 - 0.7, x1: plan.x1 + 0.7, z0: z0 - 0.7, z1: z1 + 0.7 }]
  if (gw > 0 && !ranch) {
    // one that stands behind keeps off the house's own eaves
    const g: Plan = away ? { x0: gRight ? g0 + 0.5 : g0, x1: gRight ? g1 : g1 - 0.5, z0: gz0, z1: gz1 } : { x0: g0, x1: g1, z0: gz0, z1: gz1 }
    const gwide = g.x1 - g.x0
    const body = new Body(kit, g, [0, GARAGE.eaves], wall)
    const dw = gwide > 5 ? 4.9 : 2.5
    garageDoor(kit, body, 'front', (gwide - dw) / 2, dw, r.chance(0.5))
    door = { x: (g.x0 + g.x1) / 2, w: dw, z: gz1 }
    const outer: Side = gRight ? 'right' : 'left'
    body.window(outer, (gz1 - gz0) / 2 - 0.45, 1.15, 0.9, 1.05, CARS, look({ blind: 0 }))
    body.window('back', gwide / 2 - 0.45, 1.15, 0.9, 1.05, CARS, look({ blind: 0 }))
    const level = axis === 'x'
    const across = level ? gz1 - gz0 : gwide
    const ends = gable(across, GARAGE.eaves, GARAGE.pitch)
    body.close(level ? { left: ends, right: ends } : { front: ends, back: ends })
    kit.gableRoof(g.x0, g.x1, g.z0, g.z1, GARAGE.eaves, GARAGE.pitch, axis, { roof, trim: TRIM, over: 0.35, verge: level ? (gRight ? [0, 0.3] : [0.3, 0]) : [0.25, 0.3] })
    kit.shell(g, GARAGE.eaves, axis, level ? (gz0 + gz1) / 2 : door.x, GARAGE.eaves + (across / 2) * tan(GARAGE.pitch), wall, roof)
    footprints.push({ x0: g.x0 - 0.5, x1: g.x1 + 0.5, z0: g.z0 - 0.5, z1: g.z1 + 0.5 })
  }

  /** windows in both side walls, none where the garage's roof stands before one */
  const flanks = (body: Body, base: number, floor: number, wide = 0.9, high = 1.4, spots: readonly number[] = [deep * 0.22, deep * 0.78]) => {
    for (const side of ['left', 'right'] as const) {
      for (const back of spots) {
        // the roof rises towards its ridge: as high as it comes anywhere along the sill
        if ((side === 'right') === gRight && Math.max(...[-1, 0, 1].map((k) => against(z1 - back + k * (wide / 2 + 0.1)))) > base + 0.6) continue
        sash(body, side, side === 'left' ? deep - back : back, base, wide, high, back < deep / 2 ? floor : floor + 1)
      }
    }
  }
  /** the back: a wide glass door to the garden, down from a deck or a few steps, and a window beside it */
  const rear = (body: Body, base: number) => {
    const wide = Math.min(2.3, whole * 0.36)
    const u = whole * (gRight ? 0.7 : 0.3)
    body.window('back', u - wide / 2, base + 0.03, wide, 2.05, roomAt(0, true), look({ cols: 2, rows: 1, head: undefined, blind: 0 }))
    sash(body, 'back', whole - u, base, 1, 1.35, roomAt(0, true))
    if (whole > 12) sash(body, 'back', whole / 2, base, 0.8, 1.1, roomAt(0, true))
    const x = plan.x1 - u
    if (d + z0 > 5.4) {
      const half = Math.min(2, x - plan.x0 - 0.1, plan.x1 - x - 0.1)
      kit.box(x - half, 0, z0 - 2.3, x + half, base - 0.05, z0, 'wood')
      kit.steps(x, 1.5, z0 - 2.3, base - 0.05, 'wood', 0.27, -1)
      footprints.push({ x0: x - half, x1: x + half, z0: z0 - 3.4, z1: z0 })
    } else kit.steps(x, wide + 0.2, z0, base - 0.02, 'path', 0.24, -1)
  }

  /** the front door's middle, the z its steps end at, and the beds for shrubs along the front, each off so much to a side of the door */
  let entry = { x: 0, end: 0 }
  const beds: { x0: number; x1: number; z: number; clear: number }[] = []
  const front = (body: Body, at: number, base: number, floor = 0, light = 0) => body.door('front', at - 0.53, base, 1.06, 2.1, roomAt(floor), { leaf, frame: TRIM, panels: 3, light })
  /** boards up a door's sides and over it, and a flat hood where the eaves are not so low that they shelter it */
  const surround = (body: Body, at: number, base: number, light: number, hood: boolean) => {
    const face = body.faces.front
    const high = base + 2.1 + light
    for (const [a, b] of [[at - 0.75, at - 0.54], [at + 0.54, at + 0.75]]) kit.boxOn(face, a, b, base, high + 0.01, 0, 0.06, TRIM)
    kit.boxOn(face, at - 0.82, at + 0.82, high + 0.01, high + 0.26, 0, 0.09, TRIM)
    if (hood) kit.boxOn(face, at - 0.95, at + 0.95, high + 0.26, high + 0.34, 0, 0.42, TRIM)
  }
  /** a landing before a door, and the steps up to it */
  const stoop = (x: number, half: number, out: number, base: number) => {
    kit.box(x - half, 0, z1, x + half, base, z1 + out, 'path')
    entry = { x, end: kit.steps(x, 2 * half - 0.3, z1 + out, base, 'path') }
    beds.push({ x0: m0 + 0.65, x1: m1 - 0.65, z: z1 + 0.72, clear: half + 0.75 })
    footprints.push({ x0: x - half - 0.2, x1: x + half + 0.2, z0: z1, z1: z1 + out + 0.2 })
  }
  const porched = (p: PorchPlan, l: PorchLook) => {
    const made = porch(kit, p, l)
    const [x, bay] = [bayMiddle(p, l.posts, p.entry), (p.x1 - p.x0) / p.bays]
    entry = { x, end: made.stepsEnd }
    footprints.push({ x0: p.x0 - 0.5, x1: p.x1 + 0.5, z0: z1, z1: z1 + p.deep + 0.4 })
    beds.push({ x0: p.x0 + 0.5, x1: p.x1 - 0.5, z: z1 + p.deep + 0.62, clear: Math.min(1.05, bay / 2) + 0.65 })
    return made
  }
  /** boards up the corners, and a band round the foot, of a house whose walls end at `top` */
  const dress = (body: Body, top: number, base: number) => {
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const face = body.faces[side]
      const wrap = side === 'front' || side === 'back' ? 0.03 : 0
      band(kit, face, [0, base - 0.06], 0.03, 'accent1', wrap)
      for (const [a, b] of [[-wrap, 0.14], [face.l - 0.14, face.l + wrap]]) kit.boxOn(face, a, b, base - 0.06, top, 0, 0.03, TRIM)
    }
  }
  const bandOver = (body: Body, high: number) => kit.boxOn(body.faces.front, 0.14, w - 0.14, high - 0.28, high - 0.05, 0, 0.03, TRIM)
  let top: number

  if (kind === 'colonial') {
    // two storeys, a window over a window, the door in the middle
    const eaves = FLOOR + 2 * STOREY
    const body = new Body(kit, plan, [0, eaves], wall)
    const n = w >= 8.8 ? 5 : 3
    const wide = n === 5 ? 0.9 : 1.05
    const at = (i: number) => (w * (i + 0.5)) / n
    for (let i = 0; i < n; i += 1) {
      if (i !== n >> 1) sash(body, 'front', at(i), FLOOR, wide, 1.5, roomAt(0), w / n)
      sash(body, 'front', at(i), FLOOR + STOREY, wide, 1.35, roomAt(1), w / n)
    }
    front(body, w / 2, FLOOR, 0, 0.18)
    flanks(body, FLOOR, 0)
    flanks(body, FLOOR + STOREY, 2)
    rear(body, FLOOR)
    for (const u of [0.2, 0.5, 0.8]) sash(body, 'back', w * u, FLOOR + STOREY, 0.95, 1.3, roomAt(1, true))
    dress(body, eaves - 0.05, FLOOR)
    bandOver(body, eaves)
    const x = m0 + w / 2
    if (r.chance(0.6)) {
      // a small portico on two columns
      const [half, out, y] = [1.25, 1.25, FLOOR + 2.4]
      stoop(x, half, out, FLOOR)
      for (const s of [-1, 1]) kit.post(x + s * (half - 0.2), z1 + out - 0.2, FLOOR, y, 0.1, TRIM, 0.085)
      kit.box(x - half, y, z1, x + half, y + 0.18, z1 + out, TRIM)
      kit.wall(kit.face([x - half, z1 + out - 0.03], [x + half, z1 + out - 0.03]), [[0, y + 0.18], [2 * half, y + 0.18], [half, y + 0.18 + half * tan(24)]], [], TRIM)
      kit.gableRoof(x - half, x + half, z1, z1 + out - 0.03, y + 0.18, 24, 'z', { roof, trim: TRIM, over: 0.14, verge: [0, 0.16], thick: 0.07, gutter: false })
    } else {
      surround(body, w / 2, FLOOR, 0.18, true)
      stoop(x, 0.95, 1.15, FLOOR)
    }
    if (r.chance(0.35)) {
      body.close()
      top = kit.hipRoof(plan, eaves, 27, { roof, trim: TRIM, over: 0.45 })
      kit.hullBox(plan, 0, eaves, eaves, wall, roof)
    } else {
      const pitch = r.range(30, 36)
      body.close({ left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) })
      top = kit.gableRoof(m0, m1, z0, z1, eaves, pitch, 'x', { roof, trim: TRIM, over: 0.35, verge: [0.28, 0.28] })
      kit.shell(plan, eaves, 'x', middle, eaves + (deep / 2) * tan(pitch), wall, roof)
    }
  } else if (kind === 'ranch') {
    // one long low storey, its garage come forward at one end under a gable of its own
    const base = 0.3
    const eaves = base + 2.65
    const pitch = r.range(18, 22)
    const over = 0.55
    const body = new Body(kit, plan, [0, eaves], wall)
    const left = m0 - plan.x0
    const at = (u: number, wide: number) => left + from(u, wide)
    const enter = at(0.6, 1.06) + 0.53
    front(body, enter, base)
    const picture = Math.min(2.7, w - 2.75)
    body.window('front', at(2.25, picture), base + 0.55, picture, 1.6, roomAt(0), look({ cols: 3, rows: 1 }))
    const rest = w - 2.25 - picture
    const n = rest > 4.6 ? 2 : rest > 2.1 ? 1 : 0
    for (let i = 0; i < n; i += 1) {
      const u = 2.25 + picture + (rest * (i + 0.5)) / n
      body.window('front', at(u - 0.6, 1.2), base + 0.95, 1.2, 1.2, roomAt(1), look())
      if (shut && rest / n > 2.2) shutters(kit, body.faces.front, at(u - 0.6, 1.2), base + 0.95, 1.2, 1.2, leaf)
    }
    flanks(body, base, 0, 0.9, 1.3, [deep * 0.3, deep * 0.72])
    rear(body, base)
    // stone along the foot of the front, as far as the door
    const stone = (face = body.faces.front, a = left, b = left + w, gap?: readonly [number, number]) => {
      for (const [p, q] of gap ? [[a, gap[0]], [gap[1], b]] : [[a, b]]) {
        kit.boxOn(face, p, q, 0, 0.66, 0, 0.06, 'accent1')
        kit.boxOn(face, p, q, 0.66, 0.71, 0, 0.09, TRIM)
      }
    }
    stone(body.faces.front, left, left + w, [enter - 0.53, enter + 0.53])
    stoop(plan.x0 + enter, 0.88, 1.2, base)
    const rise = tan(pitch)
    const ends = gable(deep, eaves, pitch)
    // on a shallow lot nothing comes forward: the garage's door is in the long front itself
    const ahead = Math.min(r.range(1.2, 2.4), setback - NEAREST)
    const wing: Plan | null = gw > 0 && ahead >= 0.9 ? { x0: g0, x1: g1, z0: z1, z1: z1 + ahead } : null
    if (gw > 0) {
      const low = wing ? new Body(kit, wing, [0, eaves], wall) : body
      const [u0, dw] = [wing ? 0 : g0 - plan.x0, gw > 5 ? 4.9 : 2.6]
      const side = (gw - dw) / 2
      garageDoor(kit, low, 'front', u0 + side, dw, r.chance(0.5))
      door = { x: (g0 + g1) / 2, w: dw, z: wing?.z1 ?? z1 }
      stone(low.faces.front, u0, u0 + gw, [u0 + side - 0.17, u0 + side + dw + 0.17])
      if (wing) {
        low.close({ front: gable(gw, eaves, pitch) }, ['back'])
        kit.crossGable(g0, g1, z1, wing.z1, eaves, pitch, { roof, trim: TRIM, over, verge: 0.4 })
        kit.shell({ ...wing, z0: z1 - gw / 2 }, eaves, 'z', door.x, eaves + (gw / 2) * rise, wall, roof)
        footprints.push({ x0: g0 - 0.7, x1: g1 + 0.7, z0: z1, z1: wing.z1 + 0.5 })
      }
    }
    body.close({ left: ends, right: ends })
    top = kit.gableRoof(plan.x0, plan.x1, z0, z1, eaves, pitch, 'x', { roof, trim: TRIM, over, verge: [over, over], gutters: !wing ? undefined : gRight ? [plan.x0 - over, g0 - over - GUTTER] : [g1 + over + GUTTER, plan.x1 + over] })
    kit.shell(plan, eaves, 'x', middle, eaves + (deep / 2) * rise, wall, roof)
  } else if (kind === 'cape') {
    // one storey under a steep roof with dormers
    const covered = setback >= PORCH_LEAST && r.chance(0.55)
    const eaves = FLOOR + (covered ? OVER_PORCH : 2.6)
    const pitch = r.range(42, 46)
    const t = tan(pitch)
    const body = new Body(kit, plan, [0, eaves], wall)
    let inwards = 0
    if (covered) {
      const bays = Math.max(3, Math.round(w / 2.3))
      const p: PorchPlan = { x0: m0 + 0.02, x1: m1 - 0.02, z: z1, deep: r.range(1.9, 2.2), floor: FLOOR, bays, entry: r.pick(bays === 4 ? [1, 2] : [bays >> 1]) }
      const posts = r.pick(['square', 'round'] as const)
      for (let i = 0; i < bays; i += 1) {
        const u = bayMiddle(p, posts, i) - m0
        if (i === p.entry) front(body, u, FLOOR)
        else sash(body, 'front', u, FLOOR, 1, 1.35, roomAt(0), w / bays)
      }
      inwards = porched(p, { roof, posts, head: 2.3, rails: r.chance(0.75), shape: 'slope', pitch: 11, into: { y: eaves, pitch } }).inwards
    } else {
      const n = w >= 8.8 ? 5 : 3
      for (let i = 0; i < n; i += 1) if (i !== n >> 1) sash(body, 'front', (w * (i + 0.5)) / n, FLOOR, n === 5 ? 0.9 : 1.05, 1.35, roomAt(0), w / n)
      front(body, w / 2, FLOOR)
      surround(body, w / 2, FLOOR, 0, false)
      stoop(m0 + w / 2, 0.95, 1.15, FLOOR)
    }
    flanks(body, FLOOR, 0)
    // under the roof, one each side of the chimney
    if ((deep / 2 - 1.75) * t > 1.85) flanks(body, eaves - 0.4, ATTIC, 0.8, 1.2, [deep / 2 - 1.3, deep / 2 + 1.3])
    rear(body, FLOOR)
    dress(body, eaves - 0.05, FLOOR)
    body.close({ left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) })
    top = kit.gableRoof(m0, m1, z0, z1, eaves, pitch, 'x', { roof, trim: TRIM, over: 0.35, verge: [0.25, 0.25] })
    const back = onCourse(Math.max(0.8, inwards + 0.1), deep / 2, 0.35, t)
    // as high as leaves its own ridge under the roof's
    const high = Math.min(1.5, (deep / 2 - back) * t - 0.95)
    if (high > 1.05) {
      const spots = w > 9.6 && r.chance(0.5) ? [0.2, 0.5, 0.8] : [0.26, 0.74]
      for (const u of spots) kit.dormer(m0 + w * u, z1 - back, 1.4, high, middle, top, t, ATTIC, { wall, roof, trim: TRIM, gabled: true, window: { frame: TRIM, cols: 2, rows: 2, sill: TRIM, blind: blind() } })
    }
    kit.shell(plan, eaves, 'x', middle, eaves + (deep / 2) * t, wall, roof)
  } else if (kind === 'craftsman') {
    // low and broad, its wide eaves on brackets, and a porch on tapered columns
    const street = r.chance(0.5)
    const eaves = FLOOR + (street ? 2.7 : OVER_PORCH)
    const pitch = street ? r.range(25, 28) : r.range(28, 31)
    const t = tan(pitch)
    const body = new Body(kit, plan, [0, eaves], wall)
    const { faces } = body
    const bays = w >= 7.8 ? 3 : 2
    const nested = street && bays === 3 && r.chance(0.55)
    const out = r.range(2, 2.4)
    const windowed = (u: number, bay: number) => sash(body, 'front', u, FLOOR, Math.min(1.8, bay - 0.9), 1.35, roomAt(0))
    let porchTop: number
    let inwards = 0
    const stone = (gap: number) => band(kit, faces.front, [FLOOR, FLOOR + 0.5], 0.05, 'accent1', 0.05, [gap - 0.53, gap + 0.53])
    if (nested) {
      // a smaller gable over the porch, on two of the front's three parts
      const part = w / 3
      const first = r.chance(0.5)
      const p: PorchPlan = { x0: first ? m0 + 0.02 : m0 + part, x1: first ? m1 - part : m1 - 0.02, z: z1, deep: out, floor: FLOOR, bays: 2, entry: r.pick([0, 1]) }
      const enter = bayMiddle(p, 'tapered', p.entry) - m0
      front(body, enter, FLOOR)
      windowed(bayMiddle(p, 'tapered', 1 - p.entry) - m0, part)
      windowed(first ? w - part / 2 : part / 2, part)
      stone(enter)
      porchTop = porched(p, { roof, posts: 'tapered', head: 2.16, rails: false, shape: 'gable', gable: other, pitch }).top
      beds.push({ x0: first ? m1 - part + 0.7 : m0 + 0.6, x1: first ? m1 - 0.6 : m0 + part - 0.7, z: z1 + 0.72, clear: 0 })
    } else {
      // under its own slope: in from the corners of a gable, whose eaves come down there
      const inside = street ? 0.55 : 0.02
      const p: PorchPlan = { x0: m0 + inside, x1: m1 - inside, z: z1, deep: out, floor: FLOOR, bays, entry: r.pick(upTo(0, bays - 1)) }
      for (let i = 0; i < bays; i += 1) {
        const u = bayMiddle(p, 'tapered', i) - m0
        if (i !== p.entry) windowed(u, w / bays)
        else {
          front(body, u, FLOOR)
          stone(u)
        }
      }
      const made = porched(p, { roof, posts: 'tapered', head: street ? 2.16 : 2.3, rails: r.chance(0.4), shape: 'slope', pitch: street ? 8 : 11, into: street ? undefined : { y: eaves, pitch } })
      porchTop = made.top
      inwards = made.inwards
    }
    flanks(body, FLOOR, 0, 0.95, 1.3)
    rear(body, FLOOR)
    for (const side of ['left', 'right'] as const) band(kit, faces[side], [FLOOR, FLOOR + 0.5], 0.05, 'accent1', -0.005)
    dress(body, eaves - 0.12, FLOOR)
    const [across, half] = street ? [w, w / 2] : [deep, deep / 2]
    const ends = gable(across, eaves, pitch)
    if (street && !nested && half * t > porchTop - eaves + 1.35) {
      // a low wide window in the gable
      const [ww, wh] = [1.5, 0.62]
      const v = Math.max(porchTop, eaves) + 0.28
      if (v + wh + 0.25 < eaves + (half - ww / 2 - 0.1) * t) body.window('front', w / 2 - ww / 2, v, ww, wh, ATTIC, look({ cols: 3, rows: 1, blind: 0 }))
    }
    body.close(street ? { front: ends, back: ends } : { left: ends, right: ends })
    const reach = 0.6
    top = kit.gableRoof(m0, m1, z0, z1, eaves, pitch, street ? 'z' : 'x', { roof, trim: TRIM, over: 0.6, verge: street ? [0.35, reach] : [reach, reach] })
    for (const side of street ? (['front'] as const) : (['left', 'right'] as const)) {
      if (attached && side !== 'front' && (side === 'right') === gRight) continue
      for (const u of [0.07, across * 0.27, half, across * 0.73, across - 0.07]) {
        const v = eaves + (half - Math.abs(u - half) - 0.045) * t
        // none where the porch's roof is in its way, or the chimney
        if (side === 'front' ? v - reach > porchTop - 0.1 || v < porchTop - 1 : Math.abs(u - half) > 0.9) bracket(kit, faces[side], u, v, reach - 0.06, TRIM)
      }
    }
    if (!street) {
      const back = onCourse(Math.max(1, inwards + 0.2), deep / 2, 0.6, t)
      const high = Math.min(1.05, (deep / 2 - back) * t - 0.25)
      if (high > 0.7) kit.dormer(m0 + w / 2, z1 - back, Math.min(3.4, w * 0.42), high, middle, top, t, ATTIC, { wall: other, roof, trim: TRIM, gabled: false, window: { frame: TRIM, cols: 4, rows: 1, sill: TRIM } })
    }
    kit.shell(plan, eaves, street ? 'z' : 'x', street ? (m0 + m1) / 2 : middle, eaves + half * t, wall, roof)
  } else {
    // tall and plain, a gable in the middle of its front and a porch across the whole of it
    const eaves = FLOOR + 2 * STOREY
    const pitch = r.range(36, 41)
    const t = tan(pitch)
    const body = new Body(kit, plan, [0, eaves], wall)
    const bays = Math.max(3, Math.round(w / 2.3))
    const p: PorchPlan = { x0: m0 + 0.02, x1: m1 - 0.02, z: z1, deep: r.range(1.9, 2.3), floor: FLOOR, bays, entry: r.pick(bays === 3 ? [0, 1, 2] : upTo(1, bays - 2)) }
    const posts = r.pick(['square', 'round'] as const)
    for (let i = 0; i < bays; i += 1) {
      const u = bayMiddle(p, posts, i) - m0
      if (i === p.entry) front(body, u, FLOOR)
      else sash(body, 'front', u, FLOOR, 0.95, 1.5, roomAt(0), w / bays)
    }
    porched(p, { roof, posts, head: 2.35, rails: r.chance(0.8), shape: 'slope', pitch: 11 })
    for (const u of [0.17, 0.5, 0.83]) sash(body, 'front', w * u, FLOOR + STOREY, 0.95, 1.35, roomAt(1), w / 3)
    flanks(body, FLOOR, 0)
    flanks(body, FLOOR + STOREY, 2)
    rear(body, FLOOR)
    for (const u of [0.2, 0.5, 0.8]) sash(body, 'back', w * u, FLOOR + STOREY, 0.95, 1.3, roomAt(1, true))
    dress(body, eaves - 0.05, FLOOR)
    const cw = Math.min(3.9, w * 0.42)
    const [a, b] = [(w - cw) / 2, (w + cw) / 2]
    if (r.chance(0.7)) {
      if (cw > 3.3) body.window('front', w / 2 - 0.3, eaves + 0.36, 0.6, 0.62, ATTIC, look({ head: undefined, blind: 0 }))
      body.close({ front: [[w, eaves], [b, eaves], [w / 2, eaves + (cw / 2) * t], [a, eaves], [0, eaves]], left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) })
      kit.crossGable(m0 + a, m0 + b, z1, z1, eaves, pitch, { roof, trim: TRIM, over: 0.38, verge: 0.3 })
    } else body.close({ left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) })
    top = kit.gableRoof(m0, m1, z0, z1, eaves, pitch, 'x', { roof, trim: TRIM, over: 0.38, verge: [0.28, 0.28] })
    kit.shell(plan, eaves, 'x', middle, eaves + (deep / 2) * t, wall, roof)
  }

  // the chimney: up the outside of the end wall away from the garage, or on a ranch broad and low on the ridge
  if (ranch) kit.chimney(m0 + from(2.2, 1.5) + 0.75, middle, FLOOR + 2.4, top + 0.6, 1.5, 0.75, 'accent1', 0)
  else {
    // out past the edge of the roof, whose boards and gutter end against its sides
    const [out, into, way] = [kind === 'craftsman' ? 0.8 : 0.55, 0.35, gRight ? -1 : 1]
    const x = (gRight ? m0 : m1) + (way * (out - into)) / 2
    kit.chimney(x, middle, 0, top + 0.75, out + into, 1.15, 'accent1', r.pick([1, 2]))
    footprints.push({ x0: x - out, x1: x + out, z0: middle - 0.7, z1: middle + 0.7 })
  }

  // the drive, the way to the door from the street or from the drive, and a mailbox where they meet the street
  const drive: Rect | undefined = door ? { x0: door.x - door.w / 2 - 0.25, x1: door.x + door.w / 2 + 0.25, z0: door.z, z1: 0 } : undefined
  const half = 0.6
  const turn = drive ? Math.max(entry.end + 0.4, drive.z0 + 0.3) : 0
  if (drive && !away && turn < -2.4 && r.chance(0.4)) {
    paved.push({ x0: entry.x - half, x1: entry.x + half, z0: entry.end, z1: turn + 2 * half })
    paved.push(gRight ? { x0: entry.x + half, x1: drive.x0, z0: turn, z1: turn + 2 * half } : { x0: drive.x1, x1: entry.x - half, z0: turn, z1: turn + 2 * half })
  } else paved.push({ x0: entry.x - half, x1: entry.x + half, z0: entry.end, z1: 0 })
  mailbox(kit, drive ? (gRight ? drive.x0 - 0.3 : drive.x1 + 0.3) : entry.x + half + 0.3, -0.4, leaf)

  const ground = [...paved, ...(drive ? [drive] : [])]
  const off = (x: number, z: number, gap: number) => ground.every((p) => x < p.x0 - gap || x > p.x1 + gap || z < p.z0 - gap || z > p.z1 + gap)
  // low shrubs along the front
  for (const bed of beds) {
    for (let x = bed.x0 + r.range(0, 0.3); x <= bed.x1; x += r.range(0.98, 1.35)) {
      if (Math.abs(x - entry.x) > bed.clear && off(x, bed.z, 0.55) && r.chance(0.88)) plants.push({ kind: 'bed-shrub', x, y: 0, z: bed.z })
    }
  }

  // trees where their crowns are clear of the house and of each other: on the lawn, and taller ones behind
  const crowns: Rect[] = []
  const tree = (kind: 'lawn-tree' | 'tall-tree' | 'garden-tree', wide: number, far: number, near: number): boolean => {
    const reach = wide / 2
    const [x, z] = [lotW / 2 - reach - 0.05, [far + reach + 0.05, near - reach - 0.05]]
    if (x < 0 || z[1] < z[0]) return false
    for (let i = 0; i < 24; i += 1) {
      const at = { x: r.range(-x, x), z: r.range(z[0], z[1]) }
      const crown: Rect = { x0: at.x - reach, x1: at.x + reach, z0: at.z - reach, z1: at.z + reach }
      if (!off(at.x, at.z, 0.45) || footprints.some((f) => !apart(crown, f)) || crowns.some((c) => !apart(crown, c, -0.4))) continue
      if (plants.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 0.9)) continue
      crowns.push(crown)
      plants.push({ kind, ...at, y: 0 })
      return true
    }
    return false
  }
  if (r.chance(0.9) && !tree('lawn-tree', LAWN_TREE, z1, 0)) tree('garden-tree', 2.8, z1, 0)
  if (lotW > 15 && r.chance(0.4)) tree('lawn-tree', LAWN_TREE, z1, 0)
  if (r.chance(0.7) && !tree('tall-tree', TALL_TREE, -d, z0)) tree('lawn-tree', LAWN_TREE, -d, z0)
  if (r.chance(0.5)) tree('lawn-tree', LAWN_TREE, -d, z0)

  // some gardens have a fence round them, from the back corners of the house
  if (!away && r.chance(0.45)) {
    const [f0, f1, b] = [-lotW / 2 + 0.06, lotW / 2 - 0.06, -d + 0.06]
    fence(kit, [f0, b], [f1, b])
    for (const [x, end, sign] of [[f0, Math.min(m0, gw > 0 ? g0 : m0), 1], [f1, Math.max(m1, gw > 0 ? g1 : m1), -1]] as const) {
      // short of the sill of the window nearest the corner
      const near = (attached && (sign < 0) === gRight ? gz0 : z0) + 0.5
      fence(kit, [x, b + 0.05], [x, near])
      fence(kit, [x + sign * 0.05, near - 0.05], [end, near - 0.05])
    }
  }

  return { worn: { front: kind, wall, earlier: before?.front }, solid: kit.solid, glass: kit.glass, hull: kit.hull, plants, paved, drive }
}

/** The widths of the lots that fill a run (rule 28): a run too short for two houses with a lawn is one wide lot. */
export const lawnWidths = (run: number, random: () => number): number[] => lotWidths(run, random, { least: 16, most: 26, about: [17.5, 21], spread: 2 })
