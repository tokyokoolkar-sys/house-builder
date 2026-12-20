// v23 (SPEC v23 X2), v45 (SPEC v45 phase A): the generated street. The invariants run over many seeds, four lots and
// every street choice.
import { describe, expect, it } from 'vitest'
import type { Lot, StreetContext, StreetSide, StreetStyle } from '../../core/types'
import { DRIVE_HEADROOM, DRIVE_WIDTH, partPoints } from '../street/houses/house'
import { HOUSE_STYLES, type HouseStyle } from '../street/houses/styles'
import {
  BACK_MARGIN,
  type Box,
  BOUNDARIES,
  boxesNear,
  CONTEXT_MAX,
  contextExtent,
  FAR_DEPTH_MAX,
  FAR_DEPTH_MIN,
  type Facing,
  LIGHT_INSET,
  LIGHT_SHIFT,
  LIGHT_SPACING,
  LOT_LEAST,
  LOT_WIDTH_MAX,
  roadBox,
  ROAD_WIDTH,
  seededRandom,
  SETBACK_MAX,
  SETBACK_MIN,
  SIDE_MARGIN,
  type Street,
  streetContext,
  type StreetLot,
  TREE_CLEARANCE,
  TREE_SIZES,
  windPlanBearing,
} from './street'

const LOTS: Lot[] = [
  { w: 10, d: 10 },
  { w: 24, d: 24 },
  { w: 60, d: 30 },
  { w: 60, d: 60 },
]
const CHOICES: StreetSide[][] = [
  ['top'],
  ['right'],
  ['bottom'],
  ['left'],
  ['top', 'right'],
  ['right', 'bottom'],
  ['bottom', 'left'],
  ['left', 'top'],
  ['top', 'bottom'],
  ['left', 'right'],
]
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 3)
const context = (streets: StreetSide[], seed = 1, style?: StreetStyle): StreetContext => ({ streets, seed, wind: 225, ...(style ? { style } : {}) })
const lotBox = (lot: Lot): Box => ({ minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 })
/** The gap between two boxes: negative when they overlap. */
const gap = (a: Box, b: Box) => Math.max(a.minX - b.maxX, b.minX - a.maxX, a.minZ - b.maxZ, b.minZ - a.maxZ)
const inside = (a: Box, b: Box, tolerance = 1e-6) =>
  a.minX >= b.minX - tolerance && a.maxX <= b.maxX + tolerance && a.minZ >= b.minZ - tolerance && a.maxZ <= b.maxZ + tolerance
const boxOf = (points: [number, number][]): Box => ({
  minX: Math.min(...points.map((p) => p[0])),
  maxX: Math.max(...points.map((p) => p[0])),
  minZ: Math.min(...points.map((p) => p[1])),
  maxZ: Math.max(...points.map((p) => p[1])),
})
/** A frame's local point (u across, v towards its front) in plan, turned by its facing (as street.ts and houseGeometry). */
function turn(facing: Facing, x: number, z: number, u: number, v: number): [number, number] {
  const angle = (facing * Math.PI) / 180
  const [cos, sin] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))]
  return [x + u * cos + v * sin, z - u * sin + v * cos]
}
const lotPlan = (l: StreetLot): Box => boxOf([turn(l.facing, l.cx, l.cz, -l.w / 2, -l.d / 2), turn(l.facing, l.cx, l.cz, l.w / 2, l.d / 2)])
/** a house's own box (its frame is the room's) in plan */
const housePlan = (l: StreetLot, b = l.house!.bounds): Box =>
  boxOf([turn(l.facing, l.roomX, l.roomZ, b.minX, b.minZ), turn(l.facing, l.roomX, l.roomZ, b.maxX, b.maxZ)])
/** where a lot's front faces: a unit step in plan */
const frontStep = (facing: Facing): [number, number] => {
  const [x, z] = turn(facing, 0, 0, 0, 1)
  return [x, z]
}
const point = (x: number, z: number): Box => ({ minX: x, maxX: x, minZ: z, maxZ: z })
const ours = (lot: Lot, l: StreetLot) => (l.side === 'top' || l.side === 'bottom' ? lot.d : lot.w)

describe('seededRandom', () => {
  it('is mulberry32: pinned values for seeds 1 and 0', () => {
    const one = seededRandom(1)
    expect([one(), one(), one()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522])
    const zero = seededRandom(0)
    expect([zero(), zero()]).toEqual([0.26642920868471265, 0.0003297457005828619])
  })

  it('stays in [0, 1)', () => {
    const random = seededRandom(42)
    for (let i = 0; i < 1000; i++) {
      const value = random()
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })
})

describe('the extent', () => {
  it('is the lot grown by 34 m, held to 120 x 120 m, centred on the lot', () => {
    expect(contextExtent({ w: 24, d: 24 })).toEqual({ minX: -46, maxX: 46, minZ: -46, maxZ: 46 })
    expect(contextExtent({ w: 60, d: 30 })).toEqual({ minX: -60, maxX: 60, minZ: -49, maxZ: 49 })
    expect(contextExtent({ w: 60, d: 60 })).toEqual({ minX: -60, maxX: 60, minZ: -60, maxZ: 60 })
  })
})

describe('roads', () => {
  it('lie along each street side, outside the lot, their near edge on the lot edge, the extent long, 10 m wide', () => {
    const lot = { w: 24, d: 16 }
    const { roads, extent } = streetContext(lot, context(['top', 'right']))
    expect(roads).toEqual([
      { side: 'top', x0: extent.minX, z0: -13, x1: extent.maxX, z1: -13, width: 10, carriage: 6 },
      { side: 'right', x0: 17, z0: extent.minZ, x1: 17, z1: extent.maxZ, width: 10, carriage: 6 },
    ])
    expect(roadBox(roads[0])).toEqual({ minX: extent.minX, maxX: extent.maxX, minZ: -18, maxZ: -8 })
    expect(roadBox(roads[1])).toEqual({ minX: 12, maxX: 22, minZ: extent.minZ, maxZ: extent.maxZ })
  })

  it('one side, adjacent two sides and opposite two sides give roads on exactly those sides', () => {
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        const sides = streetContext(lot, context(streets)).roads.map((road) => road.side)
        expect([...sides].sort()).toEqual([...streets].sort())
      }
    }
  })
})

/** Every rule of phase A one street breaks, as text (collected: thousands of streets of expect calls are slow). */
function broken(lot: Lot, street: Street, where: string): string[] {
  const wrong: string[] = []
  const { extent, roads, lots, lights } = street
  const roadBoxes = roads.map(roadBox)
  const plans = lots.map(lotPlan)
  if (extent.maxX - extent.minX > CONTEXT_MAX || extent.maxZ - extent.minZ > CONTEXT_MAX) wrong.push(`${where}: extent`)
  lots.forEach((l, i) => {
    const at = `${where} ${l.side} ${l.far ? 'far' : 'near'} #${l.index}`
    const plan = plans[i]
    // A2, A3: inside the extent, clear of our lot, the roads and each other, fronting a road
    if (!inside(plan, extent)) wrong.push(`${at}: outside the extent`)
    if ([lotBox(lot), ...roadBoxes].some((other) => gap(plan, other) < -1e-6)) wrong.push(`${at}: on our lot or a road`)
    if (plans.slice(i + 1).some((other) => gap(plan, other) < -1e-6)) wrong.push(`${at}: on another lot`)
    const [fx, fz] = turn(l.facing, l.cx, l.cz, 0, l.d / 2)
    const [sx, sz] = frontStep(l.facing)
    if (!roadBoxes.some((box) => boxesNear(point(fx + sx * 0.01, fz + sz * 0.01), box, 0))) wrong.push(`${at}: not fronting a road`)
    if (l.w < LOT_LEAST - 1e-6 || l.w > LOT_WIDTH_MAX + 1e-6) wrong.push(`${at}: ${l.w} wide`)
    const nearDepths = [ours(lot, l), ours(lot, l) / 2, Math.min(Math.max(ours(lot, l), 20), 30)]
    if (l.far ? l.d < LOT_LEAST - 1e-6 || l.d > FAR_DEPTH_MAX + 1e-6 : !nearDepths.some((d) => Math.abs(d - l.d) < 1e-6)) wrong.push(`${at}: ${l.d} deep`)
    // A4: the room
    if (l.setback < SETBACK_MIN - 1e-9 || l.setback > SETBACK_MAX + 1e-9) wrong.push(`${at}: setback ${l.setback}`)
    if (Math.abs(l.room.w - (l.w - 2 * SIDE_MARGIN)) > 1e-6 || Math.abs(l.room.d - (l.d - l.setback - BACK_MARGIN)) > 1e-6) wrong.push(`${at}: room`)
    if (l.d >= SETBACK_MIN + BACK_MARGIN + 5 && l.room.d < 5 - 1e-6) wrong.push(`${at}: setback took the room`)
    const fits = l.room.w >= 5 - 1e-9 && l.room.d >= 5 - 1e-9
    if (fits !== (l.house !== null)) wrong.push(`${at}: house ${l.house ? 'on a lot too small' : 'missing'}`)
    if (!l.house) {
      if (l.drive || l.trees.length || l.boundary) wrong.push(`${at}: garden things with no house`)
      return
    }
    const house = housePlan(l)
    if (!inside(house, plan)) wrong.push(`${at}: house off the lot`)
    // the house's front stands at least the setback back from the lot's front
    const front = l.d / 2 - l.setback
    const roomV = (BACK_MARGIN - l.setback) / 2
    if (l.house.bounds.maxZ + roomV > front + 1e-6) wrong.push(`${at}: house in the setback`)
    // A6: the driveway
    const drive = l.drive
    if (!drive) wrong.push(`${at}: no driveway`)
    else {
      if (!inside(drive, plan)) wrong.push(`${at}: driveway off the lot`)
      const across = l.house.drive.x1 - l.house.drive.x0
      if (Math.abs(across - DRIVE_WIDTH) > 1e-6) wrong.push(`${at}: driveway ${across} wide`)
      const edge = { 0: ['maxZ', 'maxZ'], 180: ['minZ', 'minZ'], 90: ['maxX', 'maxX'], 270: ['minX', 'minX'] } as const
      const [key] = edge[l.facing]
      if (Math.abs(drive[key] - plan[key]) > 1e-6) wrong.push(`${at}: driveway not from the front`)
      for (const part of l.house.parts) {
        const points = partPoints(part)
        if (Math.min(...points.map((p) => p[1])) >= DRIVE_HEADROOM) continue
        const box = boxOf(points.map((p) => turn(l.facing, l.roomX, l.roomZ, p[0], p[2])))
        if (gap(box, drive) < -1e-6) {
          wrong.push(`${at}: driveway through a ${part.paint} ${part.kind}`)
          break
        }
      }
    }
    // A7: the garden trees
    if (l.trees.length > 2) wrong.push(`${at}: ${l.trees.length} trees`)
    const canopies = l.trees.map((t) => {
      const h = TREE_SIZES[t.kind] / 2
      return { minX: t.x - h, maxX: t.x + h, minZ: t.z - h, maxZ: t.z + h }
    })
    canopies.forEach((c, k) => {
      if (!inside(c, plan)) wrong.push(`${at}: tree off the lot`)
      if (gap(c, house) < TREE_CLEARANCE - 1e-6) wrong.push(`${at}: tree on the house`)
      if (drive && gap(c, drive) < TREE_CLEARANCE - 1e-6) wrong.push(`${at}: tree on the driveway`)
      if (canopies.slice(k + 1).some((o) => gap(c, o) < TREE_CLEARANCE - 1e-6)) wrong.push(`${at}: trees on each other`)
    })
    // A8: the boundary, wholly inside the lot, never on our lot
    if (l.boundary) {
      const t = BOUNDARIES[l.boundary.kind].thickness / 2
      for (const s of l.boundary.segments) {
        const box = { minX: Math.min(s.x0, s.x1) - t, maxX: Math.max(s.x0, s.x1) + t, minZ: Math.min(s.z0, s.z1) - t, maxZ: Math.max(s.z0, s.z1) + t }
        if (!inside(box, plan)) wrong.push(`${at}: boundary off the lot`)
        if (gap(box, lotBox(lot)) < -1e-6) wrong.push(`${at}: boundary on our lot`)
      }
    }
  })
  // A9: the lights, at the back of a sidewalk, out of the other roads, the driveways, the lots and our lot
  for (const light of lights) {
    const at = `${where} light ${light.x},${light.z}`
    const p = point(light.x, light.z)
    const own = roadBoxes.filter((box) => boxesNear(p, box, 0))
    if (own.length !== 1) wrong.push(`${at}: in ${own.length} roads`)
    else {
      const box = own[0]
      const back = Math.min(Math.abs(light.x - box.minX), Math.abs(light.x - box.maxX), Math.abs(light.z - box.minZ), Math.abs(light.z - box.maxZ))
      if (Math.abs(back - LIGHT_INSET) > 1e-6) wrong.push(`${at}: not at the back of the sidewalk`)
      // its arm points across the sidewalk, into the road
      const [sx, sz] = frontStep(light.facing)
      if (!boxesNear(point(light.x + sx * 2, light.z + sz * 2), box, 0)) wrong.push(`${at}: arm away from the road`)
    }
    if (boxesNear(p, lotBox(lot), 0) || plans.some((plan) => boxesNear(p, plan, 0))) wrong.push(`${at}: on a lot`)
    if (lots.some((l) => l.drive && boxesNear(p, l.drive, 0.5))) wrong.push(`${at}: in a driveway`)
  }
  return wrong
}

describe('the street: the invariants (SPEC v45 A1..A9)', () => {
  for (const lot of LOTS) {
    it(`${lot.w} x ${lot.d}: every lot, house, driveway, tree, boundary and light where its rule puts it`, () => {
      const wrong: string[] = []
      for (const streets of CHOICES) {
        for (const seed of SEEDS) {
          const street = streetContext(lot, context(streets, seed))
          if (street.lots.length === 0) wrong.push(`${streets.join('+')} seed ${seed}: no lots`)
          wrong.push(...broken(lot, street, `${streets.join('+')} seed ${seed}`))
        }
      }
      expect(wrong.slice(0, 20)).toEqual([])
    }, 60_000)
  }

  it('one style streets keep the rules too', () => {
    const wrong: string[] = []
    for (const style of ['modern', 'midCentury', 'nordic', 'tropical', 'japanese'] as const) {
      for (const seed of SEEDS.slice(0, 10)) wrong.push(...broken({ w: 24, d: 24 }, streetContext({ w: 24, d: 24 }, context(['top', 'right'], seed, style)), `${style} ${seed}`))
    }
    expect(wrong.slice(0, 20)).toEqual([])
  }, 60_000)
})

describe('rows (SPEC v45 A2)', () => {
  const lot = { w: 24, d: 24 }
  it('stand only along the streets: one street gives the row across it and the rows beside our lot, nothing behind', () => {
    const { lots } = streetContext(lot, context(['top']))
    expect(lots.every((l) => l.side === 'top')).toBe(true)
    // nothing on the bottom side, nor behind our lot
    expect(lots.filter((l) => lotPlan(l).minZ >= 12 - 1e-6)).toEqual([])
    const far = lots.filter((l) => l.far)
    const near = lots.filter((l) => !l.far)
    expect(far.length).toBeGreaterThan(3)
    expect(near.filter((l) => l.cx < 0).length).toBeGreaterThan(0)
    expect(near.filter((l) => l.cx > 0).length).toBeGreaterThan(0)
    // across the road, from its far edge; beside our lot, from our lot's edge line, as deep as our lot
    expect(far.every((l) => Math.abs(lotPlan(l).maxZ - (-12 - ROAD_WIDTH)) < 1e-6)).toBe(true)
    expect(near.every((l) => Math.abs(lotPlan(l).minZ + 12) < 1e-6 && Math.abs(l.d - 24) < 1e-6)).toBe(true)
  })

  it('face their street: far top 0, near top 180, far right 270, near right 90, bottom and left mirrored', () => {
    const facings = (streets: StreetSide[]) => {
      const out: Record<string, Set<number>> = {}
      for (const l of streetContext(lot, context(streets)).lots) (out[`${l.side} ${l.far ? 'far' : 'near'}`] ??= new Set()).add(l.facing)
      return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]))
    }
    expect(facings(['top', 'right'])).toEqual({ 'top far': [0], 'right far': [270], 'top near': [180], 'right near': [90] })
    expect(facings(['bottom', 'left'])).toEqual({ 'bottom far': [180], 'left far': [90], 'bottom near': [0], 'left near': [270] })
  })

  it('at a corner, the block across the junction faces the top or bottom street', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const corner = streetContext(lot, context(['top', 'right'], seed)).lots.filter((l) => l.cx > 22 && l.cz < -22)
      expect(corner.length).toBeGreaterThan(0)
      expect(corner.every((l) => l.side === 'top' && l.far && l.facing === 0)).toBe(true)
    }
  })

  it("beside our lot, a row is our lot deep held to 20..30 m; on a corner the side street's row never deeper than our lot", () => {
    const depths = (size: number, streets: StreetSide[]) =>
      new Set(streetContext({ w: size, d: size }, context(streets)).lots.filter((l) => !l.far).map((l) => `${l.side} ${l.d}`))
    expect(depths(10, ['top'])).toEqual(new Set(['top 20']))
    expect(depths(24, ['top'])).toEqual(new Set(['top 24']))
    expect(depths(60, ['top'])).toEqual(new Set(['top 30']))
    expect(depths(10, ['left'])).toEqual(new Set(['left 20']))
    expect(depths(10, ['top', 'right'])).toEqual(new Set(['top 20', 'right 10']))
    expect(depths(60, ['top', 'right'])).toEqual(new Set(['top 30', 'right 30']))
  })

  it('on a through lot, the flank rows split our lot only when each half keeps 16 m; else the first street takes it all', () => {
    const near = (size: number) => streetContext({ w: size, d: size }, context(['top', 'bottom'])).lots.filter((l) => !l.far)
    expect(new Set(near(40).map((l) => `${l.side} ${l.d}`))).toEqual(new Set(['top 20', 'bottom 20']))
    expect(new Set(near(24).map((l) => `${l.side} ${l.d}`))).toEqual(new Set(['top 24']))
  })

  it('no boundary runs along our lot\'s edge, on any street (A8)', () => {
    const wrong: string[] = []
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        for (const seed of SEEDS.slice(0, 10)) {
          for (const l of streetContext(lot, context(streets, seed)).lots) {
            if (!l.boundary) continue
            const t = BOUNDARIES[l.boundary.kind].thickness
            for (const s of l.boundary.segments) if (alongOurEdge(lot, s, t)) wrong.push(`${lot.w}x${lot.d} ${streets} ${seed}: ${JSON.stringify(s)}`)
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it('a side lying only partly along our lot\'s edge keeps the part past our corner (A8)', () => {
    // a 10 m lot with the top street: the near lots beside it are 20 m deep, so their sides run 10 m past our back corner
    let kept = 0
    for (const seed of SEEDS) {
      for (const l of streetContext({ w: 10, d: 10 }, context(['top'], seed)).lots) {
        if (l.far || !l.boundary) continue
        for (const s of l.boundary.segments) {
          const t = BOUNDARIES[l.boundary.kind].thickness
          if (Math.abs(s.x0 - s.x1) < 1e-9 && Math.abs(Math.abs(s.x0) - 5) <= t / 2 + 1e-6) {
            expect(Math.min(s.z0, s.z1)).toBeGreaterThanOrEqual(5 - 1e-6)
            kept++
          }
        }
      }
    }
    expect(kept).toBeGreaterThan(SEEDS.length / 2)
  })

  it('the last lot of a run has a boundary on its far side too; the others on one side and the back (A8)', () => {
    const wrong: string[] = []
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        const { lots } = streetContext(lot, context(streets, 5))
        lots.forEach((l, i) => {
          if (!l.boundary || gap(lotPlan(l), lotBox(lot)) < 0.01) return
          const next = lots[i + 1]
          const last = !next || next.side !== l.side || next.far !== l.far || next.index === 0
          if (l.boundary.segments.length !== (last ? 3 : 2)) wrong.push(`${lot.w}x${lot.d} ${streets} ${l.side}${l.far ? 'F' : 'N'}#${l.index}: ${l.boundary.segments.length}`)
        })
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it('every lot is as deep as rule A2 gives, on every street choice (far, near, corner and through lots)', () => {
    const clamp = (v: number) => Math.min(FAR_DEPTH_MAX, Math.max(FAR_DEPTH_MIN, v))
    const across = (side: StreetSide) => side === 'top' || side === 'bottom'
    const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const
    const wrong: string[] = []
    for (const size of [10, 19.9, 24, 32, 41.2, 60]) {
      for (const other of [10, 24, 41.2]) {
        const lot = { w: size, d: other }
        for (const streets of CHOICES) {
          const street = streetContext(lot, context(streets, 3))
          for (const l of street.lots) {
            const depth = ours(lot, l)
            let want: number
            if (l.far) want = Math.min(clamp(depth), (across(l.side) ? street.extent.maxZ : street.extent.maxX) - depth / 2 - ROAD_WIDTH)
            else if (streets.includes(opposite[l.side])) want = depth / 2 >= 16 ? depth / 2 : depth
            else if (!across(l.side) && streets.some((o) => across(o))) want = Math.min(clamp(depth), depth)
            else want = clamp(depth)
            if (Math.abs(l.d - want) > 1e-6) wrong.push(`${lot.w}x${lot.d} ${streets} ${l.side}${l.far ? 'F' : 'N'}#${l.index}: ${l.d}, not ${want}`)
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it('a far row and a near row along one road cut their lots from streams of their own (A3)', () => {
    let same = 0
    for (const seed of SEEDS.slice(0, 20)) {
      const { lots } = streetContext({ w: 24, d: 24 }, context(['top'], seed))
      const first = (far: boolean) => lots.find((l) => l.far === far && l.index === 0)!
      if (first(true).w === first(false).w && JSON.stringify(first(true).spec) === JSON.stringify(first(false).spec)) same++
    }
    expect(same).toBeLessThan(5)
  })
})

/** whether a boundary's centre line, of thickness t, runs along our lot's edge for more than a millimetre */
function alongOurEdge(lot: Lot, s: { x0: number; z0: number; x1: number; z1: number }, t: number): boolean {
  const [hx, hz] = [lot.w / 2, lot.d / 2]
  const overlap = (a0: number, a1: number, h: number) => Math.min(Math.max(a0, a1), h) - Math.max(Math.min(a0, a1), -h) > 1e-3
  if (Math.abs(s.x0 - s.x1) < 1e-9 && Math.abs(Math.abs(s.x0) - hx) <= t / 2 + 1e-6) return overlap(s.z0, s.z1, hz)
  if (Math.abs(s.z0 - s.z1) < 1e-9 && Math.abs(Math.abs(s.z0) - hz) <= t / 2 + 1e-6) return overlap(s.x0, s.x1, hx)
  return false
}

/** pairs of houses side by side: neighbours in a run, both with a house */
function sideBySide(street: Street): [StreetLot, StreetLot][] {
  const pairs: [StreetLot, StreetLot][] = []
  street.lots.forEach((l, i) => {
    const before = street.lots[i - 1]
    if (before && before.side === l.side && before.far === l.far && before.index === l.index - 1 && before.house && l.house) pairs.push([before, l])
  })
  return pairs
}

describe('styles (SPEC v45 A5)', () => {
  it('Mixed: two houses side by side never share a roof family, and every style turns up', () => {
    const seen = new Set<string>()
    for (const lot of LOTS) {
      for (const seed of SEEDS.slice(0, 20)) {
        const street = streetContext(lot, context(['top', 'right'], seed))
        for (const [a, b] of sideBySide(street)) expect(a.spec!.roof).not.toBe(b.spec!.roof)
        for (const l of street.lots) if (l.spec) seen.add(l.spec.style)
      }
    }
    expect([...seen].sort()).toEqual(['japanese', 'midCentury', 'modern', 'nordic', 'tropical'])
  })

  it('one style: every house that style; side by side, a repeated roof changes the variant', () => {
    for (const style of ['modern', 'midCentury', 'nordic', 'tropical', 'japanese'] as const) {
      for (const seed of SEEDS.slice(0, 10)) {
        const street = streetContext({ w: 24, d: 24 }, context(['top'], seed, style))
        expect(street.lots.every((l) => !l.spec || l.spec.style === style)).toBe(true)
        for (const [a, b] of sideBySide(street)) {
          if (a.spec!.roof === b.spec!.roof) expect(a.spec!.variant).not.toBe(b.spec!.variant)
        }
      }
    }
  })

  it('a style with two roof families or more never repeats one side by side', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      for (const [a, b] of sideBySide(streetContext({ w: 24, d: 24 }, context(['top'], seed, 'japanese')))) expect(a.spec!.roof).not.toBe(b.spec!.roof)
    }
  })
})

describe('the street as a whole', () => {
  it('the same inputs give the same street', () => {
    for (const lot of LOTS) {
      for (const streets of CHOICES) expect(streetContext(lot, context(streets, 99))).toEqual(streetContext(lot, context(streets, 99)))
    }
  })

  it('changing only the seed moves the lots, never the roads or the extent', () => {
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        const a = streetContext(lot, context(streets, 5))
        const b = streetContext(lot, context(streets, 6))
        expect(b.roads).toEqual(a.roads)
        expect(b.extent).toEqual(a.extent)
        expect(b.lots).not.toEqual(a.lots)
      }
    }
  })

  it('the wind and the order of the sides change nothing', () => {
    const lot = { w: 24, d: 24 }
    const a = streetContext(lot, { streets: ['top', 'left'], seed: 3, wind: 0 })
    expect(streetContext(lot, { streets: ['left', 'top'], seed: 3, wind: 90 })).toEqual(a)
  })

  it('turning a second street on keeps the lots it does not reach, house and all (A3)', () => {
    const lot = { w: 24, d: 24 }
    for (const seed of SEEDS.slice(0, 20)) {
      const one = streetContext(lot, context(['top'], seed)).lots.filter((l) => l.far && lotPlan(l).maxX < 12 - LOT_WIDTH_MAX)
      const two = streetContext(lot, context(['top', 'right'], seed)).lots
      expect(one.length).toBeGreaterThan(0)
      for (const l of one) {
        const same = two.find((o) => o.side === l.side && o.far && o.index === l.index && Math.abs(o.cx - l.cx) < 1e-9)
        expect(same && { cx: same.cx, w: same.w, spec: same.spec, house: same.house, drive: same.drive, trees: same.trees }).toEqual({
          cx: l.cx,
          w: l.w,
          spec: l.spec,
          house: l.house,
          drive: l.drive,
          trees: l.trees,
        })
      }
    }
  })

  it('a Mixed street saved before v45 (no style) is the same street as one saved Mixed', () => {
    const lot = { w: 24, d: 24 }
    expect(streetContext(lot, context(['top', 'right'], 8, 'mixed'))).toEqual(streetContext(lot, context(['top', 'right'], 8)))
  })

  it('boxesNear holds a gap of exactly the clearance as apart', () => {
    const a: Box = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }
    expect(boxesNear(a, { minX: 1.5, maxX: 2, minZ: 0, maxZ: 1 }, 0.5)).toBe(false)
    expect(boxesNear(a, { minX: 1.4, maxX: 2, minZ: 0, maxZ: 1 }, 0.5)).toBe(true)
  })
})

describe('windPlanBearing (as core/sun sunDirection turns the sun)', () => {
  // A plan bearing b points along (sin b, -cos b): 0 is -z (screen-up in Plan), 90 is +x.
  const from = (bearing: number) => [Math.sin((bearing * Math.PI) / 180), -Math.cos((bearing * Math.PI) / 180)]

  it('with north 0, a wind from the east comes from +x', () => {
    const [x, z] = from(windPlanBearing({ streets: ['top'], seed: 0, wind: 90 }, 0))
    expect(x).toBeCloseTo(1)
    expect(z).toBeCloseTo(0)
  })

  it('with north 90, a wind from the north comes from +x', () => {
    const [x, z] = from(windPlanBearing({ streets: ['top'], seed: 0, wind: 0 }, 90))
    expect(x).toBeCloseTo(1)
    expect(z).toBeCloseTo(0)
  })

  it('is (north + wind) mod 360', () => {
    expect(windPlanBearing({ streets: ['top'], seed: 0, wind: 225 }, 200)).toBe(65)
    expect(windPlanBearing({ streets: ['top'], seed: 0, wind: 0 }, 0)).toBe(0)
  })
})

describe('rule A5 against rule A9 (SPEC v45)', () => {
  it('Mixed never draws the compact house while a style whose roof differs from the one before fits the room', () => {
    const wrong: string[] = []
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        for (const seed of SEEDS.slice(0, 8)) {
          const street = streetContext(lot, context(streets, seed))
          street.lots.forEach((l, i) => {
            if (!l.house) return
            const prev = street.lots[i - 1]
            const before = prev && prev.side === l.side && prev.far === l.far && prev.index === l.index - 1 ? prev.spec : null
            const fits = (Object.keys(HOUSE_STYLES) as HouseStyle[]).filter(
              (st) => HOUSE_STYLES[st].roofs.some((r) => r !== before?.roof) && l.room.w >= HOUSE_STYLES[st].least.w && l.room.d >= HOUSE_STYLES[st].least.d,
            )
            if (fits.length > 0 && l.house.compact) wrong.push(`${lot.w}x${lot.d} ${streets} ${seed}: compact though ${fits} fit`)
          })
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it('a pole stands at its slot (every 25 m) or up to 3 m from it, on alternate sides, and never where its slot is in another reserve', () => {
    const wrong: string[] = []
    for (const lot of [...LOTS, { w: 10, d: 19.9 }, { w: 19.9, d: 10 }]) {
      for (const streets of CHOICES) {
        for (const seed of [1, 2, 3]) {
          const street = streetContext(lot, context(streets, seed))
          const boxes = street.roads.map(roadBox)
          street.roads.forEach((r, k) => {
            const box = boxes[k]
            const horizontal = r.z0 === r.z1
            const from = horizontal ? street.extent.minX : street.extent.minZ
            for (const light of street.lights.filter((l) => boxesNear(point(l.x, l.z), box, 0) && !boxes.some((o, j) => j !== k && boxesNear(point(l.x, l.z), o, 0)))) {
              const along = horizontal ? light.x : light.z
              const slot = Math.round((along - from - LIGHT_SPACING / 2) / LIGHT_SPACING)
              const at = from + LIGHT_SPACING / 2 + slot * LIGHT_SPACING
              const where = `${lot.w}x${lot.d} ${streets} ${seed} ${r.side} pole ${along}`
              if (Math.abs(along - at) > LIGHT_SHIFT + 1e-6) wrong.push(`${where}: ${along - at} m off its slot`)
              const low = slot % 2 === 0
              const acrossAt = horizontal ? light.z : light.x
              const back = horizontal ? (low ? box.minZ : box.maxZ) : low ? box.minX : box.maxX
              if (Math.abs(Math.abs(acrossAt - back) - LIGHT_INSET) > 1e-6) wrong.push(`${where}: on the wrong side`)
              const spot = horizontal ? point(at, light.z) : point(light.x, at)
              if (boxes.some((o, j) => j !== k && boxesNear(spot, o, 0.5))) wrong.push(`${where}: its slot is in another reserve`)
            }
          })
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
  })
})
