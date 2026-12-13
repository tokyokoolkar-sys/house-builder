// v23 (SPEC v23 X2): the generated street. The invariants run over 200 seeds, four lots and every street choice.
import { describe, expect, it } from 'vitest'
import type { Lot, StreetContext, StreetSide } from '../../core/types'
import {
  type Box,
  boxesNear,
  CLEARANCE,
  CONTEXT_MAX,
  contextExtent,
  neighbourBox,
  placeHouse,
  roadBox,
  seededRandom,
  streetContext,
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
const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 3)
const context = (streets: StreetSide[], seed = 1): StreetContext => ({ streets, seed, wind: 225 })
const lotBox = (lot: Lot): Box => ({ minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 })
/** The gap between two boxes: negative when they overlap. */
const gap = (a: Box, b: Box) => Math.max(a.minX - b.maxX, b.minX - a.maxX, a.minZ - b.maxZ, b.minZ - a.maxZ)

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
  it('lie along each street side, outside the lot, their near edge on the lot edge, the extent long', () => {
    const lot = { w: 24, d: 16 }
    const { roads, extent } = streetContext(lot, context(['top', 'right']))
    expect(roads).toEqual([
      { side: 'top', x0: extent.minX, z0: -12, x1: extent.maxX, z1: -12, width: 8, carriage: 6 },
      { side: 'right', x0: 16, z0: extent.minZ, x1: 16, z1: extent.maxZ, width: 8, carriage: 6 },
    ])
    expect(roadBox(roads[0])).toEqual({ minX: extent.minX, maxX: extent.maxX, minZ: -16, maxZ: -8 })
    expect(roadBox(roads[1])).toEqual({ minX: 12, maxX: 20, minZ: extent.minZ, maxZ: extent.maxZ })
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

describe('neighbours: the invariants', () => {
  for (const lot of LOTS) {
    it(`${lot.w} x ${lot.d}: never near our lot, a road or each other; inside the extent; seeded`, () => {
      const wrong: string[] = []
      for (const streets of CHOICES) {
        for (const seed of SEEDS) {
          const { extent, roads, neighbours } = streetContext(lot, context(streets, seed))
          const where = `${streets.join('+')} seed ${seed}`
          if (extent.maxX - extent.minX > CONTEXT_MAX || extent.maxZ - extent.minZ > CONTEXT_MAX) wrong.push(`${where}: extent`)
          if (neighbours.length === 0) wrong.push(`${where}: no neighbours`)
          const boxes = neighbours.map(neighbourBox)
          const blocked = [lotBox(lot), ...roads.map(roadBox)]
          boxes.forEach((box, i) => {
            if (box.minX < extent.minX || box.maxX > extent.maxX || box.minZ < extent.minZ || box.maxZ > extent.maxZ) wrong.push(`${where}: #${i} outside`)
            if (blocked.some((other) => gap(box, other) < CLEARANCE)) wrong.push(`${where}: #${i} near the lot or a road`)
            if (boxes.slice(i + 1).some((other) => gap(box, other) < CLEARANCE)) wrong.push(`${where}: #${i} near a neighbour`)
          })
        }
      }
      // Collected, not asserted one by one: 2000 streets of expect calls are slow under a full run.
      expect(wrong).toEqual([])
    }, 60_000)
  }

  it('every neighbour is a 1 or 2 storey box, 3 m a storey, flat or gable, turned 0 or 90, sides at least 5 m', () => {
    for (const lot of LOTS) {
      for (const seed of SEEDS.slice(0, 20)) {
        for (const n of streetContext(lot, context(['top', 'left'], seed)).neighbours) {
          expect([1, 2]).toContain(n.storeys)
          expect(n.height).toBe(n.storeys * 3)
          expect(['flat', 'gable']).toContain(n.roof)
          expect([0, 90]).toContain(n.turn)
          expect(n.w).toBeGreaterThanOrEqual(5)
          expect(n.d).toBeGreaterThanOrEqual(5)
        }
      }
    }
  })

  it('stand on every side of the lot, the rows facing our lot: top and bottom turned 0, left and right 90', () => {
    const lot = { w: 24, d: 24 }
    const { neighbours } = streetContext(lot, context(['top']))
    const top = neighbours.filter((n) => n.cz < -12)
    const bottom = neighbours.filter((n) => n.cz > 12)
    const left = neighbours.filter((n) => n.cx < -12 && Math.abs(n.cz) < 12)
    const right = neighbours.filter((n) => n.cx > 12 && Math.abs(n.cz) < 12)
    for (const row of [top, bottom, left, right]) expect(row.length).toBeGreaterThan(0)
    expect(top.every((n) => n.turn === 0)).toBe(true)
    expect(bottom.every((n) => n.turn === 0)).toBe(true)
    expect([...left, ...right].every((n) => n.turn === 90)).toBe(true)
  })

  it('across a road, a row stands back from the road; off the street, the row starts at our lot', () => {
    const lot = { w: 24, d: 24 }
    const { neighbours } = streetContext(lot, context(['top']))
    // Set back 3..6 m from the front: across the 8 m road (from z = -20), or from our lot's edge (z = 12).
    const topFronts = neighbours.filter((n) => n.cz < -12).map((n) => -neighbourBox(n).maxZ)
    for (const front of topFronts) expect(front).toBeGreaterThanOrEqual(20 + 3 - 1e-6)
    for (const front of topFronts) expect(front).toBeLessThanOrEqual(20 + 6 + 1e-6)
    const bottomFronts = neighbours.filter((n) => n.cz > 12).map((n) => neighbourBox(n).minZ)
    for (const front of bottomFronts) expect(front).toBeGreaterThanOrEqual(12 + 3 - 1e-6)
    for (const front of bottomFronts) expect(front).toBeLessThanOrEqual(12 + 6 + 1e-6)
  })

  it('the same inputs give the same street', () => {
    for (const lot of LOTS) {
      for (const streets of CHOICES) expect(streetContext(lot, context(streets, 99))).toEqual(streetContext(lot, context(streets, 99)))
    }
  })

  it('changing only the seed moves the neighbours, never the roads or the extent', () => {
    for (const lot of LOTS) {
      for (const streets of CHOICES) {
        const a = streetContext(lot, context(streets, 5))
        const b = streetContext(lot, context(streets, 6))
        expect(b.roads).toEqual(a.roads)
        expect(b.extent).toEqual(a.extent)
        expect(b.neighbours).not.toEqual(a.neighbours)
      }
    }
  })

  it('the wind and the order of the sides change nothing', () => {
    const lot = { w: 24, d: 24 }
    const a = streetContext(lot, { streets: ['top', 'left'], seed: 3, wind: 0 })
    expect(streetContext(lot, { streets: ['left', 'top'], seed: 3, wind: 90 })).toEqual(a)
  })

  it('boxesNear holds a gap of exactly the clearance as apart', () => {
    const a: Box = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 }
    expect(boxesNear(a, { minX: 1.5, maxX: 2, minZ: 0, maxZ: 1 }, 0.5)).toBe(false)
    expect(boxesNear(a, { minX: 1.4, maxX: 2, minZ: 0, maxZ: 1 }, 0.5)).toBe(true)
  })
})

describe('one neighbour house on its lot', () => {
  it('on a 10..18 x 12..30 m lot: set back 3..6 m, 40..70 percent of the lot, sides >= 5 m, inside the lot', () => {
    const random = seededRandom(7)
    for (let i = 0; i < 2000; i++) {
      const width = 10 + random() * 8
      const depth = 12 + random() * 18
      const placed = placeHouse(width, depth, random)!
      expect(placed).not.toBeNull()
      const setback = placed.back - placed.d / 2
      expect(setback).toBeGreaterThanOrEqual(3 - 1e-9)
      expect(setback).toBeLessThanOrEqual(6 + 1e-9)
      const share = (placed.w * placed.d) / (width * depth)
      expect(share).toBeGreaterThanOrEqual(0.4 - 1e-9)
      expect(share).toBeLessThanOrEqual(0.7 + 1e-9)
      expect(Math.min(placed.w, placed.d)).toBeGreaterThanOrEqual(5)
      expect(placed.across - placed.w / 2).toBeGreaterThanOrEqual(CLEARANCE)
      expect(placed.across + placed.w / 2).toBeLessThanOrEqual(width - CLEARANCE)
      expect(placed.back + placed.d / 2).toBeLessThanOrEqual(depth)
    }
  })

  it('no house when not even 5 x 5 m fits behind a 3 m setback', () => {
    expect(placeHouse(6, 20, seededRandom(1))).toBeNull()
    expect(placeHouse(12, 8, seededRandom(1))).toBeNull()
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
