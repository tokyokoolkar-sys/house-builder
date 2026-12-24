// v23 (SPEC v23 X2), v45 (SPEC v45 phase A), v53: the generated street. The invariants run over many seeds, four lots,
// every street choice and every kind of street; what each kind adds: countryStreets.test.ts, packedRow, tightStreet.
import { describe, expect, it } from 'vitest'
import type { Lot, StreetContext, StreetSide, StreetStyle } from '../../core/types'
import { STREET_STYLES } from '../../core/streetStyle'
import {
  type Box,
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
  roadBox,
  ROAD_WIDTH,
  seededRandom,
  type Street,
  streetContext,
  type StreetLot,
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
/** A frame's local point (u across, v towards its front) in plan, turned by its facing (as street.ts and neighbourGeometry). */
function turn(facing: Facing, x: number, z: number, u: number, v: number): [number, number] {
  const angle = (facing * Math.PI) / 180
  const [cos, sin] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))]
  return [x + u * cos + v * sin, z - u * sin + v * cos]
}
const lotPlan = (l: StreetLot): Box => boxOf([turn(l.facing, l.cx, l.cz, -l.w / 2, -l.d / 2), turn(l.facing, l.cx, l.cz, l.w / 2, l.d / 2)])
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

/** Every rule of phase A one street breaks, as text (collected: hundreds of streets of expect calls are slow). */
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
    const nearDepths = [ours(lot, l), ours(lot, l) / 2, Math.min(Math.max(ours(lot, l), 20), 30)]
    if (l.far ? l.d < LOT_LEAST - 1e-6 || l.d > FAR_DEPTH_MAX + 1e-6 : !nearDepths.some((d) => Math.abs(d - l.d) < 1e-6)) wrong.push(`${at}: ${l.d} deep`)
    // the house stands on the middle of the front edge, and what is paved before it on its lot
    const [hx, hz] = turn(l.facing, l.cx, l.cz, 0, l.d / 2)
    if (Math.hypot(l.neighbour.x - hx, l.neighbour.z - hz) > 1e-6) wrong.push(`${at}: house off the middle of its front`)
    // A6: a driveway goes in from the front edge
    if (l.drive) {
      if (!inside(l.drive, plan)) wrong.push(`${at}: driveway off the lot`)
      const key = ({ 0: 'maxZ', 180: 'minZ', 90: 'maxX', 270: 'minX' } as const)[l.facing]
      if (Math.abs(l.drive[key] - plan[key]) > 1e-6) wrong.push(`${at}: driveway not from the front`)
    }
  })
  for (const paved of street.paved) if (!plans.some((plan) => inside(paved, plan))) wrong.push(`${where}: paved off the lots`)
  if (lights.length === 0) wrong.push(`${where}: no lights`)
  // the tight street's lamps hang on its wire poles (tightStreet.test.ts)
  if (street.wires.length > 0) return wrong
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
    it(`${lot.w} x ${lot.d}: every lot, house, driveway and light where its rule puts it, on every kind of street`, () => {
      const wrong: string[] = []
      for (const streets of CHOICES) {
        SEEDS.slice(0, 24).forEach((seed, i) => {
          const style = STREET_STYLES[i % STREET_STYLES.length]
          const street = streetContext(lot, context(streets, seed, style))
          if (street.lots.length === 0) wrong.push(`${style} ${streets.join('+')} seed ${seed}: no lots`)
          wrong.push(...broken(lot, street, `${style} ${streets.join('+')} seed ${seed}`))
        })
      }
      expect(wrong.slice(0, 20)).toEqual([])
    }, 60_000)
  }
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

  it('a far row and a near row along one road cut their lots, and build their houses, from streams of their own (A3)', () => {
    let same = 0
    for (const seed of SEEDS.slice(0, 20)) {
      const { lots } = streetContext({ w: 24, d: 24 }, context(['top'], seed, 'dutch'))
      const first = (far: boolean) => lots.find((l) => l.far === far && l.index === 0)!
      expect(first(true).seed).not.toBe(first(false).seed)
      if (JSON.stringify(first(true).neighbour.house.worn) === JSON.stringify(first(false).neighbour.house.worn)) same++
    }
    expect(same).toBeLessThan(5)
  })
})

describe('the street as a whole', () => {
  it('the same inputs give the same street', () => {
    for (const lot of LOTS) {
      CHOICES.forEach((streets, i) => {
        const same = context(streets, 99, STREET_STYLES[i % STREET_STYLES.length])
        expect(JSON.stringify(streetContext(lot, same))).toBe(JSON.stringify(streetContext(lot, same)))
      })
    }
  })

  it('changing only the seed moves the lots, never the roads or the extent', () => {
    for (const lot of LOTS) {
      CHOICES.forEach((streets, i) => {
        const [a, b] = [5, 6].map((seed) => streetContext(lot, context(streets, seed, STREET_STYLES[i % STREET_STYLES.length])))
        expect(b.roads).toEqual(a.roads)
        expect(b.extent).toEqual(a.extent)
        const houses = ({ lots }: Street) => JSON.stringify(lots.map(({ w, neighbour }) => [w, neighbour.house.worn]))
        expect(houses(b)).not.toBe(houses(a))
      })
    }
  })

  it('the wind and the order of the sides change nothing', () => {
    const lot = { w: 24, d: 24 }
    const a = streetContext(lot, { streets: ['top', 'left'], seed: 3, wind: 0 })
    expect(JSON.stringify(streetContext(lot, { streets: ['left', 'top'], seed: 3, wind: 90 }))).toBe(JSON.stringify(a))
  })

  it('turning a second street on changes only the rows it cuts, and the houses of no other (A3)', () => {
    for (const style of STREET_STYLES) {
      for (const seed of SEEDS.slice(0, 5)) {
        const across = (streets: StreetSide[]) => JSON.stringify(streetContext({ w: 24, d: 24 }, context(streets, seed, style)).lots.filter((l) => l.side === 'top' && l.far))
        expect(across(['top', 'bottom']), `${style} ${seed}`).toBe(across(['top']))
        expect(across(['top', 'right']), `${style} ${seed}`).not.toBe(across(['top']))
      }
    }
  })

  it('a street with no style is a suburb', () => {
    const lot = { w: 24, d: 24 }
    const street = JSON.stringify(streetContext(lot, context(['top', 'right'], 8)))
    expect(street).toBe(JSON.stringify(streetContext(lot, context(['top', 'right'], 8, 'suburb'))))
    for (const style of ['dutch', 'japanese', 'village'] as const) expect(street).not.toBe(JSON.stringify(streetContext(lot, context(['top', 'right'], 8, style))))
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

describe('the light poles (SPEC v45 A9)', () => {
  it('a pole stands at its slot (every 25 m) or a few metres from it, on alternate sides, and never where its slot is in another reserve', () => {
    const wrong: string[] = []
    for (const lot of [...LOTS, { w: 10, d: 19.9 }, { w: 19.9, d: 10 }]) {
      for (const streets of CHOICES) {
        for (const [seed, style] of [[1, 'suburb'], [2, 'dutch'], [3, 'village']] as const) {
          const street = streetContext(lot, context(streets, seed, style))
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
