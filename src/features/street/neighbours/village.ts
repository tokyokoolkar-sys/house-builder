// v53 (SPEC v53 rules 35 to 42): one house of the village lane, countryside: a low stone cottage, a tall house with its end to
// the lane, a farm with its barn; a dry stone wall or a hedge along the lane, and an orchard behind some.
import { randomTools, seededRandom } from '../../../core/random'
import { Body, coursesIn, gable, GUTTER, Kit, onCourse, tan, type Plan, type Side, type Spot, type WindowLook } from './kit'
import { lotWidths } from './lotWidths'
import { FRUIT_TREE, HEDGE, LAWN_TREE, TALL_TREE, type HouseBuilder, type HousePlant, type NeighbourHouse, type Rect } from './neighbour'
import { DOORS, ROOFS, WALLS, type Paint } from './paints'
import { apart, offWays, treePlanter } from './planting'
import { BARN, barn, doorstep, flatHood, gableHood, leanHood, openGate, PORCH, railFence, stonePorch, stoneWall, WALL } from './villageParts'

const STOREY = 2.45
const FLOOR = 0.1
/** where the walls of a house of two storeys end: close over its upper windows */
const TWO = FLOOR + 2 * STOREY - 0.45
const OVER = 0.25
const VERGE = 0.12
const COURSE = 0.27
/** a front is at least this far from the lane, but for a house that stands on it; and at least so much ground is behind */
const NEAREST = 1.2
const ON_LANE = 0.15
const BEHIND = 1.2
/** beside a house to the edge of its lot: at least, and with the way to a side door */
const SIDE = 0.35
const PASSAGE = 1.75
/** a way is so wide, the gap in the wall for it so much wider on both sides */
const WAY = 1
const GAP = 0.12
const DRIVE = 3
/** how far before a front its shrubs stand: clear of the sills */
const BED = 0.62
const KINDS = ['cottage', 'gable', 'wing', 'pair', 'farm'] as const
type Kind = (typeof KINDS)[number]
/** what a lot must be for two of them */
const PAIR_LEAST = 12.4
const FARM_LEAST = { w: 13, d: 18, beside: 16 } as const
const TRIM: Paint = 'trim'
const ATTIC = 8

/** the middle of a hedge along the lane */
const HEDGEROW = -0.4

/** A clipped hedge along the lane from x `a` to `b`: pieces of one length, evenly spread and grown into each other. */
function hedge(plants: HousePlant[], a: number, b: number): void {
  const [kind, size] = b - a >= HEDGE.long ? (['hedge', HEDGE.long] as const) : (['short-hedge', HEDGE.short] as const)
  const into = 0.2
  // a hair more than whole pieces is no piece more: no two are ever in one place
  const n = Math.max(1, Math.ceil((b - a - into - 0.03) / (size - into)))
  for (let i = 0; i < n; i += 1) plants.push({ kind, x: n === 1 ? (a + b) / 2 : a + size / 2 + ((b - a - size) * i) / (n - 1), y: 0, z: HEDGEROW })
}

export const village: HouseBuilder = ({ w: lotW, d, seed, right: beyondRight, left: beyondLeft, before }): NeighbourHouse => {
  const r = randomTools(seededRandom(seed))
  const kit = new Kit()
  const plants: HousePlant[] = []
  const paved: Rect[] = []
  const edge = lotW / 2

  const fits = (k: Kind) => (k === 'pair' ? lotW >= PAIR_LEAST : k !== 'farm' || (lotW >= FARM_LEAST.w && d >= FARM_LEAST.d))
  const kind = r.pick(KINDS.filter((k) => k !== before?.front && k !== before?.earlier && fits(k)))
  const wall = r.pick(WALLS.filter((p) => p !== before?.wall))
  const [roof, leaf] = [r.pick(ROOFS), r.pick(DOORS)]
  const pitch = r.range(44, 50)
  const t = tan(pitch)
  const cover = { roof, trim: TRIM, over: OVER, course: COURSE }

  const footprints: Rect[] = []
  /** what a shrub keeps off besides */
  const things: Rect[] = []
  /** the gaps in the wall along the lane */
  const gaps: { x0: number; x1: number }[] = []
  /** the beds along the fronts, and the doors in them */
  const beds: { x0: number; x1: number; z: number }[] = []
  const doors: number[] = []
  let drive: Rect | undefined
  /** how far back the house goes, all of it */
  let back = 0

  const blind = () => (r.chance(0.3) ? r.pick([0.2, 0.36, 0.5]) : 0)
  const hooded = r.chance(0.55)
  const casement = (body: Body, side: Side, at: number, v: number, w: number, h: number, room: number, more: Partial<WindowLook> = {}) =>
    body.window(side, at - w / 2, v, w, h, room, { frame: TRIM, sill: TRIM, head: hooded ? TRIM : undefined, cols: w > 1.3 ? 3 : 2, rows: h > 0.7 ? 2 : 1, blind: blind(), ...more })
  const below = (body: Body, side: Side, at: number, room: number, w = 1.1) => casement(body, side, at, FLOOR + 0.85, w, 1.15, room)
  const above = (body: Body, side: Side, at: number, room: number, w = 0.9) => casement(body, side, at, FLOOR + STOREY + 0.6, w, 0.98, room, { head: undefined })
  const entrance = (body: Body, side: Side, at: number, room: number) => {
    body.door(side, at - 0.5, FLOOR, 1, 2.05, room, { leaf, frame: TRIM, panels: 2, glazed: r.chance(0.35) })
    doorstep(kit, body.faces[side], at, FLOOR, 0.45)
  }
  /** the way from a front door to the lane, `out` from the wall at `z`, and a gate at the end of it */
  const wayOut = (x: number, z: number) => {
    paved.push({ x0: x - WAY / 2, x1: x + WAY / 2, z0: z, z1: 0 })
    gaps.push({ x0: x - WAY / 2 - GAP, x1: x + WAY / 2 + GAP })
  }
  /** where the house stands: so far back that `deep` and the ground behind it still fit */
  const settle = (deep: number, most: number) => Math.max(NEAREST, Math.min(r.range(1.7, most), d - BEHIND - deep))
  const grown = (p: Plan, by = 0.4): Rect => ({ x0: p.x0 - by, x1: p.x1 + by, z0: p.z0 - by, z1: p.z1 + by })
  /** a chimney on a ridge: `along` it and `across`, over a roof that goes `run` from its ridge to the wall */
  const stack = (x: number, z: number, top: number, axis: 'x' | 'z', along: number, across: number, run: number, pots: number) => {
    // its sides are never in one plane with the edge of a course, where the two would flicker
    const step = (run + OVER) / coursesIn((run + OVER) * Math.hypot(1, t), COURSE)
    const beside = Math.abs(across / 2 - Math.round(across / 2 / step) * step)
    const wide = beside < 0.015 ? across + 0.06 : across
    kit.chimney(x, z, top - 0.14 - (wide / 2 + 0.15) * t, top + r.range(0.75, 1.1), axis === 'x' ? along : wide, axis === 'x' ? wide : along, wall, pots)
  }

  /** a lower part against an end or the back of the house, with a roof of its own under the house's */
  const lean = (p: Plan, axis: 'x' | 'z', free: 1 | -1, windowed: Side, doored = false) => {
    const eaves = FLOOR + 2.25
    const body = new Body(kit, p, [0, eaves], wall)
    const { l } = body.faces[windowed]
    casement(body, windowed, doored ? l * 0.72 : l / 2, FLOOR + 0.95, 0.8, 0.85, 6)
    if (doored) entrance(body, windowed, l * 0.28, 6)
    const across = axis === 'x' ? p.z1 - p.z0 : p.x1 - p.x0
    const ends = gable(across, eaves, pitch)
    const end: Side = axis === 'z' ? 'back' : free > 0 ? 'right' : 'left'
    const inner: Side = axis === 'z' ? 'front' : free > 0 ? 'left' : 'right'
    body.close({ [end]: ends }, [inner])
    kit.gableRoof(p.x0, p.x1, p.z0, p.z1, eaves, pitch, axis, { ...cover, verge: axis === 'x' && free > 0 ? [0, VERGE] : [VERGE, 0] })
    kit.shell(p, eaves, axis, axis === 'x' ? (p.z0 + p.z1) / 2 : (p.x0 + p.x1) / 2, eaves + (across / 2) * t, wall, roof)
    footprints.push(grown(p))
    back = Math.min(back, p.z0)
  }

  interface Long {
    x0: number
    x1: number
    /** its front and how deep it is */
    z1: number
    deep: number
    /** under the roof with dormers, or with a whole upper storey */
    low: boolean
    homes: 1 | 2
    /** the gable that comes forward at its right end or its left one */
    wing?: { wide: number; ahead: number; way: 1 | -1 }
    /** the end a barn or a lower part is at */
    blankEnd?: 1 | -1
  }
  /** a house with its long side to the lane */
  const long = ({ x0, x1, z1, deep, low, homes, wing, blankEnd }: Long) => {
    const z0 = z1 - deep
    const plan: Plan = { x0, x1, z0, z1 }
    const middle = (z0 + z1) / 2
    const eaves = low ? FLOOR + STOREY + r.range(0.55, 0.9) : TWO
    const body = new Body(kit, plan, [0, eaves], wall)
    const w = x1 - x0
    back = Math.min(back, z0)
    footprints.push(grown(plan))

    // the front: bays of one width, a door in one of them or one for each home
    const [u0, u1] = wing ? (wing.way > 0 ? [0, w - wing.wide] : [wing.wide, w]) : [0, w]
    const n = homes === 2 ? 2 * Math.max(2, Math.round(w / 2 / 2.4)) : Math.max(2, Math.round((u1 - u0) / 2.35))
    const at = (i: number) => u0 + ((u1 - u0) * (i + 0.5)) / n
    const bay = (u1 - u0) / n
    const first = homes === 2 ? r.pick(n > 4 ? [0, 1, 2] : [0, 1]) : wing ? r.pick(wing.way > 0 ? [n - 1, n - 2] : [0, 1]) : n > 3 ? r.pick([1, 2]) : 1
    const entries = homes === 2 ? [first, n - 1 - first] : [first]
    const small = Math.min(1.1, bay - 0.85)
    // over a door: a stone, a little roof, or a porch, whichever goes under the eaves
    const lift = eaves - OVER * t
    const over = r.pick((['flat', 'flat', 'lean', 'gable', 'porch', 'porch', 'porch'] as const).filter((k) => (k === 'lean' ? lift > 2.78 : k === 'gable' ? lift > 3.2 : k === 'porch' ? lift > 3.75 && z1 <= -PORCH.out - 1.1 && bay > (homes === 2 ? 2.3 : 2.22) : true)))
    for (let i = 0; i < n; i += 1) {
      const room = homes === 2 ? (i < n / 2 ? 0 : 4) : Math.min(1, i)
      const [x, enters] = [x0 + at(i), entries.includes(i)]
      if (enters) {
        doors.push(x)
        if (over === 'porch') {
          body.door('front', at(i) - 0.5, FLOOR, 1, 2.05, room, { leaf, frame: TRIM, panels: 2 })
          stonePorch(kit, x, z1, FLOOR, wall, roof)
          footprints.push({ x0: x - PORCH.half - 0.15, x1: x + PORCH.half + 0.15, z0: z1, z1: z1 + PORCH.out + 0.15 })
          things.push({ x0: x - PORCH.half, x1: x + PORCH.half, z0: z1, z1: z1 + PORCH.out })
          wayOut(x, z1 + PORCH.out)
        } else {
          entrance(body, 'front', at(i), room)
          footprints.push({ x0: x - 0.95, x1: x + 0.95, z0: z1, z1: z1 + 0.85 })
          if (over === 'flat') flatHood(kit, body.faces.front, at(i), FLOOR + 2.17)
          else if (over === 'lean') leanHood(kit, x, z1, FLOOR + 2.14, roof)
          else gableHood(kit, x, z1, FLOOR + 2.14, roof)
          wayOut(x, z1 + 0.45)
        }
      } else below(body, 'front', at(i), room, small)
      if (!low && !(enters && over === 'porch')) above(body, 'front', at(i), room + 2, Math.min(0.9, small))
    }

    // the ends: hardly a window, off the middle, where the flue goes up
    const ends = (['left', 'right'] as const).filter((side) => {
      const way = side === 'left' ? -1 : 1
      return way !== blankEnd && (side === 'left' ? x0 + edge : edge - x1) >= 1
    })
    // of two homes the right one has rooms of its own
    const [own, attic] = [(x: number) => (homes === 2 && x > w / 2 ? 4 : 0), (x: number) => (homes === 2 && x > w / 2 ? ATTIC + 1 : ATTIC)]
    for (const side of ends) {
      const off = r.pick([-1, 1]) * 1.15
      const at = side === 'left' ? 0 : w
      if (low) casement(body, side, deep / 2 + off, FLOOR + STOREY + 0.35, 0.75, 0.9, attic(at), { head: undefined })
      else if (r.chance(0.7)) above(body, side, deep / 2 + off, 2 + own(at), 0.8)
      if (r.chance(0.5)) below(body, side, deep / 2 + off, own(at), 0.95)
    }

    // the back: a door to the garden for each home, and small windows
    const m = Math.max(homes * 2, Math.round(w / 2.7))
    const rear = (i: number) => (w * (i + 0.5)) / m
    const out = homes === 2 ? [r.pick([0, (m >> 1) - 1]), m - 1] : [r.pick([0, m - 1])]
    for (let i = 0; i < m; i += 1) {
      // this side goes from the right end to the left one
      const room = 1 + own(w - rear(i))
      if (out.includes(i)) entrance(body, 'back', rear(i), room)
      else below(body, 'back', rear(i), room, 1)
      if (!low && (i % 2 === 0 || r.chance(0.5))) above(body, 'back', rear(i), room + 2)
    }

    // the roof, with the gable that comes forward out of it
    const tops: Partial<Record<Side, readonly Spot[]>> = { left: gable(deep, eaves, pitch), right: gable(deep, eaves, pitch) }
    body.close(tops)
    let gutters: readonly [number, number] | undefined
    if (wing) {
      const { wide, ahead, way } = wing
      // in from the end of the house by as much as its eaves reach farther than the house's own edge there
      const inset = OVER - VERGE
      const [c0, c1] = way > 0 ? [x1 - wide, x1 - inset] : [x0 + inset, x0 + wide]
      const p: Plan = { x0: c0, x1: c1, z0: z1, z1: z1 + ahead }
      const fore = new Body(kit, p, [0, eaves], wall)
      const half = (c1 - c0) / 2
      below(fore, 'front', half, 0, wide > 3.7 ? 1.6 : 1.2)
      const high = low ? FLOOR + STOREY + 0.55 : FLOOR + STOREY + 0.65
      // no stone over one up in the gable: on a narrow one it would reach into the slopes
      casement(fore, 'front', half, high, 1, 1, 2, low ? { head: undefined } : {})
      if (!low) casement(fore, 'front', half, TWO + 0.6, 0.36, 0.62, ATTIC, { cols: 1, rows: 1, blind: 0, head: undefined })
      fore.close({ front: gable(2 * half, eaves, pitch) }, ['back'])
      kit.crossGable(c0, c1, z1, p.z1, eaves, pitch, { ...cover, verge: VERGE })
      kit.shell({ ...p, z0: z1 - half }, eaves, 'z', (c0 + c1) / 2, eaves + half * t, wall, roof)
      footprints.push(grown(p))
      gutters = way > 0 ? [x0 - VERGE, c0 - OVER - GUTTER] : [c1 + OVER + GUTTER, x1 + VERGE]
      if (r.chance(0.5)) beds.push({ x0: c0 + 0.5, x1: c1 - 0.5, z: p.z1 + BED })
    }
    const top = kit.gableRoof(x0, x1, z0, z1, eaves, pitch, 'x', { ...cover, verge: [VERGE, VERGE], gutters })
    kit.shell(plan, eaves, 'x', middle, eaves + (deep / 2) * t, wall, roof)
    beds.push({ x0: x0 + u0 + 0.5, x1: x0 + u1 - 0.5, z: z1 + BED })

    // chimneys in the ends, and one between two homes
    const [a, b] = [x0 + 0.46, x1 - 0.46]
    if (homes === 2) stack((x0 + x1) / 2, middle, top, 'x', 1.3, 0.8, deep / 2, 4)
    const only = homes === 1 && w < 8.6 && r.chance(0.5) ? r.pick([-1, 1]) : 0
    if (only !== 1) stack(a, middle, top, 'x', 0.72, 0.95, deep / 2, 2)
    if (only !== -1) stack(b, middle, top, 'x', 0.72, 0.95, deep / 2, 2)

    // dormers over the bays, clear of the gable that comes forward
    if (!low) return
    const behind = onCourse(0.3, deep / 2, OVER, t, COURSE)
    const spots = Array.from({ length: n }, (_, i) => at(i)).filter((u) => !wing || (wing.way > 0 ? u1 - u : u - u0) > 1.35)
    const some = spots.filter(() => r.chance(0.72)).slice(0, 4)
    for (const u of some.length > 0 || wing ? some : spots.slice(0, 1)) kit.dormer(x0 + u, z1 - behind, 1.24, 1.16, middle, top, t, attic(u), { wall, roof, trim: TRIM, gabled: true, window: { frame: TRIM, cols: 2, rows: 2, sill: TRIM, blind: blind() } })
  }

  const deepest = d - NEAREST - BEHIND
  if (kind === 'gable') {
    // its end to the lane, right on it at times, and the door in its side
    const wide = r.range(5.4, Math.min(6.2, lotW - SIDE - PASSAGE))
    const way = r.pick([-1, 1] as const)
    const slack = lotW - SIDE - PASSAGE - wide
    const x0 = way > 0 ? -edge + SIDE + r.range(0, slack) : -edge + PASSAGE + r.range(0, slack)
    const x1 = x0 + wide
    const z1 = r.chance(0.4) ? -ON_LANE : -settle(8, 3.2)
    const tail = r.chance(0.5) && d + z1 >= 8 + 3 + BEHIND ? r.range(3, 3.8) : 0
    const deep = Math.min(r.range(8, 10.5), d + z1 - BEHIND - tail)
    const plan: Plan = { x0, x1, z0: z1 - deep, z1 }
    const body = new Body(kit, plan, [0, TWO], wall)
    back = plan.z0
    footprints.push(grown(plan))
    for (const k of [0.27, 0.73]) {
      below(body, 'front', wide * k, 0, 1)
      above(body, 'front', wide * k, 2)
    }
    casement(body, 'front', wide / 2, TWO + 0.7, 0.7, 0.85, ATTIC, { head: undefined })
    const n = Math.max(3, Math.round(deep / 2.5))
    for (const side of ['left', 'right'] as const) {
      const inner = (side === 'right') === way > 0
      if (!inner && (side === 'left' ? x0 + edge : edge - x1) < 1) continue
      for (let i = 0; i < n; i += 1) {
        const from = (deep * (i + 0.5)) / n
        const u = side === 'right' ? from : deep - from
        const room = i < n / 2 ? 0 : 1
        if (inner && i === 1) {
          entrance(body, side, u, room)
          flatHood(kit, body.faces[side], u, FLOOR + 2.17)
          const [a, b] = way > 0 ? [x1 + 0.45, x1 + 0.45 + WAY] : [x0 - 0.45 - WAY, x0 - 0.45]
          wayOut((a + b) / 2, z1 - from - 0.6)
          footprints.push({ x0: x0 - 0.65, x1: x1 + 0.65, z0: z1 - from - 0.9, z1: z1 - from + 0.9 })
          things.push({ x0: way > 0 ? x1 : a, x1: way > 0 ? b : x0, z0: z1 - from - 0.7, z1: z1 - from + 0.7 })
        } else if (inner || r.chance(0.6)) below(body, side, u, room, 0.9)
        if (i % 2 === 0 || r.chance(0.6)) above(body, side, u, room + 2)
      }
    }
    if (tail > 0) {
      const inset = r.range(0.35, 0.7)
      lean({ x0: x0 + inset, x1: x1 - inset, z0: plan.z0 - tail, z1: plan.z0 }, 'z', -1, 'back', true)
      casement(body, 'back', wide / 2, FLOOR + 2.25 + (wide / 2 - inset) * t + 0.75, 0.6, 0.7, ATTIC, { head: undefined })
    } else {
      entrance(body, 'back', wide * 0.28, 1)
      below(body, 'back', wide * 0.72, 1, 1)
      above(body, 'back', wide / 2, 3)
    }
    body.close({ front: gable(wide, TWO, pitch), back: gable(wide, TWO, pitch) })
    const top = kit.gableRoof(x0, x1, plan.z0, z1, TWO, pitch, 'z', { ...cover, verge: [VERGE, VERGE] })
    kit.shell(plan, TWO, 'z', (x0 + x1) / 2, TWO + (wide / 2) * t, wall, roof)
    stack((x0 + x1) / 2, z1 - 0.46, top, 'z', 0.72, 1.1, wide / 2, 3)
    if (r.chance(0.65)) stack((x0 + x1) / 2, plan.z0 + 0.46, top, 'z', 0.72, 0.95, wide / 2, 2)
    if (z1 > -0.9) gaps.push({ x0, x1 })
    else beds.push({ x0: x0 + 0.5, x1: x1 - 0.5, z: z1 + BED })
  } else if (kind === 'farm') {
    const s = r.pick([-1, 1] as const)
    const beside = lotW >= FARM_LEAST.beside && r.chance(0.75)
    const deep = r.range(5.5, 6.1)
    const z1 = -Math.min(settle(deep, 3), beside ? d - 13.4 : d - 15.2)
    const low = r.chance(0.6)
    // the drive goes in on the barn's side, straight to its doors
    const bw = 6.2
    const centre = s * (beside ? edge - 0.5 - bw / 2 : edge - 2.3)
    const room = beside ? lotW - 0.45 - 0.5 - bw - 0.9 : lotW - 0.4 - 2.3 - DRIVE / 2 - 0.45
    const w = Math.min(room, r.range(7.4, 8.8))
    const outer = -s * (edge - 0.42) + s * r.range(0, Math.min(0.8, room - w))
    long({ x0: Math.min(outer, outer + s * w), x1: Math.max(outer, outer + s * w), z1, deep, low, homes: 1, blankEnd: beside ? s : undefined })
    const bz1 = beside ? z1 - r.range(3.6, 5) : -d + 0.45 + 5.2
    const bl = Math.min(lotW - 1, r.range(8.5, 10.5))
    const p: Plan = beside ? { x0: centre - bw / 2, x1: centre + bw / 2, z0: Math.max(-d + 0.4, bz1 - r.range(7.4, 9)), z1: bz1 } : { x0: s > 0 ? edge - 0.5 - bl : -edge + 0.5, x1: s > 0 ? edge - 0.5 : -edge + 0.5 + bl, z0: -d + 0.45, z1: bz1 }
    barn(kit, { ...p, axis: beside ? 'z' : 'x', door: centre - p.x0 }, { wall: r.pick(WALLS.filter((k) => k !== wall)), roof: r.pick(ROOFS), leaf, boards: r.chance(0.5) })
    footprints.push(grown(p, BARN.over + 0.12))
    back = Math.min(back, p.z0)
    drive = { x0: centre - DRIVE / 2, x1: centre + DRIVE / 2, z0: bz1, z1: 0 }
    gaps.push({ x0: drive.x0 - GAP, x1: drive.x1 + GAP })
    if (r.chance(0.6)) {
      const x = s > 0 ? drive.x1 + GAP / 2 : drive.x0 - GAP / 2
      openGate(kit, x, DRIVE, 'bars')
      things.push({ x0: x - 0.1, x1: x + 0.1, z0: -DRIVE - 0.6, z1: 0 })
    }
  } else {
    const free = lotW - 2 * SIDE
    const winged = kind === 'wing'
    const ahead = winged ? Math.min(r.range(0.5, 1.5), Math.max(0.5, deepest - 5.4)) : 0
    const deep = Math.min(r.range(5.4, 6.2), deepest - ahead)
    const z1 = -(ahead + settle(deep + ahead, 4.6))
    // some ground beside it wherever the lot has any to spare
    const most = Math.max(Math.min(free, 7.3), lotW - 1.6)
    const w = Math.min(most, kind === 'pair' ? r.range(10.8, 13) : winged ? r.range(8, 10.2) : r.range(7.2, 9.8))
    const low = kind === 'cottage' || r.chance(kind === 'pair' ? 0.55 : 0.45)
    // a lower part at one end where there is room for it
    const more = kind === 'cottage' && free - w > 2.6 && r.chance(0.55) ? Math.min(free - w, r.range(2.6, 3.6)) : 0
    const way = r.pick([-1, 1] as const)
    const start = -(w + more) / 2 + r.range(-0.5, 0.5) * (free - w - more)
    const x0 = way < 0 ? start + more : start
    long({ x0, x1: x0 + w, z1, deep, low, homes: kind === 'pair' ? 2 : 1, wing: winged ? { wide: Math.min(r.range(3.5, 4.3), w - 3.9), ahead, way } : undefined, blankEnd: more > 0 ? way : undefined })
    if (more > 0) {
      const inset = r.range(0.4, 0.9)
      const [a, b] = way > 0 ? [x0 + w, x0 + w + more] : [x0 - more, x0]
      lean({ x0: a, x1: b, z0: z1 - deep + inset, z1: z1 - inset }, 'x', way, 'front')
    }
  }

  // along the lane a dry stone wall or a hedge, open where a way goes in and where the house itself stands
  const stone = r.chance(0.6)
  const runs: { x0: number; x1: number }[] = []
  let from = -edge
  for (const { x0, x1 } of [...gaps.sort((a, b) => a.x0 - b.x0), { x0: edge, x1: edge }]) {
    if (x0 - from >= HEDGE.short) {
      runs.push({ x0: from, x1: x0 })
      if (stone) stoneWall(kit, r, from, x0)
      // into the one next door, or there would be a slit between the two
      else hedge(plants, from === -edge && beyondLeft === 'house' ? from - 0.1 : from, x0 === edge && beyondRight === 'house' ? x0 + 0.1 : x0)
    }
    from = Math.max(from, x1)
  }
  // a wooden gate stands open in some ways, hung where the wall or the hedge ends, on the outer side if it can
  if (r.chance(0.5)) {
    for (const p of paved) {
      if (p.z1 - p.z0 < 1.9) continue
      const outer = p.x0 + p.x1 > 0 ? 1 : -1
      const side = [outer, -outer].find((s) => runs.some((run) => Math.abs(s > 0 ? run.x0 - p.x1 - GAP : run.x1 - p.x0 + GAP) < 1e-6))
      if (side === undefined) continue
      const x = side > 0 ? p.x1 + GAP / 2 : p.x0 - GAP / 2
      const leafed = { x0: x - 0.06, x1: x + 0.06, z0: -0.46 - 0.05 - WAY, z1: 0 }
      if (!things.every((q) => apart(leafed, q, 0.02))) continue
      openGate(kit, x, WAY, 'pickets')
      things.push(leafed)
    }
  }
  // a rail fence along a road that crosses here, from behind the wall or the hedge
  const sides = [...(beyondLeft === 'road' ? [-1] : []), ...(beyondRight === 'road' ? [1] : [])]
  for (const s of sides) railFence(kit, [s * (edge - 0.08), (stone ? WALL.back : HEDGEROW - HEDGE.deep / 2) - 0.02], [s * (edge - 0.08), -d + 0.12])

  const ground = [...paved, ...(drive ? [drive] : [])]
  // flowers and low shrubs along the front
  if (r.chance(0.8)) {
    for (const bed of beds) {
      if (bed.z > -1.25) continue
      for (let x = bed.x0 + r.range(0, 0.4); x <= bed.x1; x += r.range(1, 1.5)) {
        const at: Rect = { x0: x - 0.5, x1: x + 0.5, z0: bed.z - 0.5, z1: bed.z + 0.5 }
        if (doors.every((q) => Math.abs(q - x) > 1.25) && offWays(ground, x, bed.z, 0.55) && things.every((q) => apart(at, q)) && r.chance(0.75)) plants.push({ kind: 'bed-shrub', x, y: 0, z: bed.z })
      }
    }
  }
  const tree = treePlanter(r, { w: lotW, ways: ground, taken: footprints, plants })
  if (r.chance(0.55)) tree('garden-tree', 2.8, back, 0)

  // an orchard behind some, its fruit trees in rows inside a fence with a gap to go in
  const near = back - 1.4
  const [cols, rows] = [Math.min(3, Math.floor((lotW - 0.9) / 3.5)), Math.min(3, Math.floor((near + d - 0.9) / 3.5))]
  if (kind !== 'farm' && cols >= 2 && rows >= 2 && r.chance(0.42)) {
    const [f0, f1, b0] = [-edge + 0.08, edge - 0.08, -d + 0.06]
    const front = Math.min(near, -d + 0.9 + rows * 4.2)
    const [stepX, stepZ] = [(lotW - 0.9) / cols, (front + d - 0.9) / rows]
    let trees = cols * rows
    for (let i = 0; i < cols; i += 1) {
      for (let k = 0; k < rows; k += 1) {
        // one is gone here and there
        if (trees > 4 && r.chance(0.1)) {
          trees -= 1
          continue
        }
        const spare = (step: number) => Math.min(0.2, (step - FRUIT_TREE) / 2)
        plants.push({ kind: 'fruit-tree', x: -edge + 0.45 + stepX * (i + 0.5) + r.range(-1, 1) * spare(stepX), y: 0, z: -d + 0.45 + stepZ * (k + 0.5) + r.range(-1, 1) * spare(stepZ) })
      }
    }
    const opening = r.range(f0 + 1.5, f1 - 2.7)
    railFence(kit, [f0, b0], [f1, b0])
    // up to the fence along a road, where there is one
    const short = (s: number) => (sides.includes(s) ? 0.06 : 0)
    railFence(kit, [f0 + short(-1), front], [opening, front])
    railFence(kit, [opening + 1.2, front], [f1 - short(1), front])
    for (const [x, s] of [[f0, -1], [f1, 1]] as const) if (!sides.includes(s)) railFence(kit, [x, b0 + 0.05], [x, front - 0.05])
  } else {
    if (r.chance(0.8) && !tree('tall-tree', TALL_TREE, -d, back)) tree('lawn-tree', LAWN_TREE, -d, back)
    if (r.chance(0.55)) tree('lawn-tree', LAWN_TREE, -d, back)
  }

  return { worn: { front: kind, wall, earlier: before?.front }, solid: kit.solid, glass: kit.glass, hull: kit.hull, plants, paved, drive }
}

/** The widths of the lots that fill a run (rule 35). */
export const laneWidths = (run: number, random: () => number): number[] => lotWidths(run, random, { least: 10, most: 19, about: [12.5, 16], spread: 3.5 })
