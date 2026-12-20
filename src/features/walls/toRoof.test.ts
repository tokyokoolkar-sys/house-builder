// Walls "up to roof" (SPEC v15 rules 17–20).
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { specProblem } from '../openings/placement'
import { overLimit, overLimitText } from '../openings/stand'
import { addOpening } from './testDocs'
import { raisedRuns } from '../roofs/raised'
import { GABLE_ENDS, roofGeometry } from '../roofs/roofGeometry'
import { roofSurfaceAt } from '../roofs/surface'
import { wallPrisms } from './footprint'
import { at, docWith } from './testDocs'
import { lowestTopOver, raisedTop, roofCoversWall, topLineAt } from './toRoof'
import { setToRoof } from './toRoofEdit'

/** A 4 × 3 m box of walls: s (z = 0), e (x = 4), n (z = 3), w (x = 0), under a roof of that rectangle. */
function house(style: RoofShape['style'] = 'gable', patch: Partial<RoofShape> = {}): HouseDoc {
  const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })
  const nodes = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: [0, 0, 0, 0],
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    // The ridge along x, at z = 1.5: the gable's ends stand on e and w.
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...patch,
  }
  return doc
}

const raise = (doc: HouseDoc, ...ids: string[]) => {
  for (const id of ids) doc.walls[id].toRoof = true
  return doc
}

const under = (doc: HouseDoc, x: number, z: number) => roofSurfaceAt(doc, doc.roofs.r, at(x, z))!.under

/** Every corner of the wall's top pieces, with its height and the roof's underside straight over it. */
function topCorners(doc: HouseDoc, id: string) {
  const wall = doc.walls[id]
  const prisms = wallPrisms(wall, [], WALL_HEIGHT, [0, 0], 0, raisedTop(doc, wall))
  return prisms.flatMap((prism) => prism.corners.map((corner) => ({ ...corner, top: corner.top ?? prism.top })))
}

describe('the wall card offers "Up to roof" (SPEC v15 rule 17)', () => {
  it('where a pitched roof of its level covers some of its line', () => {
    const doc = house()
    expect(roofCoversWall(doc, doc.walls.e)).toBe(true)
    doc.walls.far = { ...doc.walls.e, id: 'far', a: at(9, 0), b: at(9, 3) }
    expect(roofCoversWall(doc, doc.walls.far)).toBe(false)
    // Half under the roof still counts.
    doc.walls.half = { ...doc.walls.e, id: 'half', a: at(2, 1), b: at(9, 1) }
    expect(roofCoversWall(doc, doc.walls.half)).toBe(true)
  })

  it('not under a flat roof, nor under a roof of another level', () => {
    expect(roofCoversWall(house('flat'), house('flat').walls.e)).toBe(false)
    const doc = house('gable', { levelId: 'upper' })
    doc.levels.push({ id: 'upper', height: 3 })
    expect(roofCoversWall(doc, doc.walls.e)).toBe(false)
  })

  it('turns on and off as one commit each, and refuses a curved wall', () => {
    const doc = house()
    doc.walls.bent = { ...doc.walls.s, id: 'bent', a: at(0, 1), b: at(4, 1), bulge: 0.5 }
    useHouse.getState().load(doc)
    useUI.setState({ toasts: [] } as never)
    setToRoof('e', true)
    expect(useHouse.getState().doc.walls.e.toRoof).toBe(true)
    setToRoof('e', false)
    expect('toRoof' in useHouse.getState().doc.walls.e).toBe(false)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.walls.e.toRoof).toBe(true)
    setToRoof('bent', true)
    expect(useHouse.getState().doc.walls.bent.toRoof).toBeUndefined()
  })
})

describe('a wall up to the roof (SPEC v15 rules 17, 19)', () => {
  beforeEach(() => useUI.setState({ selection: null }))

  it('keeps its own top while off', () => {
    expect(raisedTop(house(), house().walls.e)).toBeNull()
  })

  it('reaches the gable’s underside at the ridge within 1 mm, and the roof draws no end triangles there', () => {
    const doc = raise(house(), 'e', 'w')
    for (const id of ['e', 'w']) {
      const top = raisedTop(doc, doc.walls[id])!
      const peak = Math.max(...top.map((p) => p.top))
      expect(Math.abs(peak - under(doc, id === 'e' ? 4 : 0, 1.5))).toBeLessThan(0.001)
      // Straight from each end up to the ridge: three corners.
      expect(top).toHaveLength(3)
    }
    const geometry = roofGeometry(doc.roofs.r, WALL_HEIGHT, false, undefined, raisedRuns(doc, doc.roofs.r))
    expect(geometry.groups.filter((group) => group.materialIndex === GABLE_ENDS)).toEqual([])
  })

  it('follows the underside exactly along its line, never poking through', () => {
    for (const [style, patch] of [
      ['gable', { pitchDegB: 50 }],
      ['shed', { highEdge: 1 }],
      ['butterfly', { ridgeAlongFirstEdge: false, pitchDeg: 20, pitchDegB: 30 }],
      ['hip', {}],
    ] as const) {
      const doc = raise(house(style, patch), 's', 'e', 'n', 'w')
      for (const id of ['s', 'e', 'n', 'w']) {
        const wall = doc.walls[id]
        const top = raisedTop(doc, wall)
        if (!top) continue
        const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
        for (let k = 0; k <= 40; k++) {
          const s = (k / 40) * length
          const p = at(wall.a.x + ((wall.b.x - wall.a.x) * s) / length, wall.a.z + ((wall.b.z - wall.a.z) * s) / length)
          const roof = roofSurfaceAt(doc, doc.roofs.r, p)
          const expected = Math.max(WALL_HEIGHT, roof ? roof.under : WALL_HEIGHT)
          expect(Math.abs(topLineAt(top, s)(s) - expected)).toBeLessThan(1e-6)
        }
        // The pieces drawn have their corners on that line too.
        for (const corner of topCorners(doc, id)) {
          if ((corner.s ?? 0) < 0 || (corner.s ?? 0) > length) continue
          const p = { x: corner.x, z: corner.z }
          const onLine = at(wall.a.x + ((wall.b.x - wall.a.x) * corner.s!) / length, wall.a.z + ((wall.b.z - wall.a.z) * corner.s!) / length)
          const roof = roofSurfaceAt(doc, doc.roofs.r, onLine)
          expect(corner.top).toBeLessThanOrEqual(Math.max(WALL_HEIGHT, roof?.under ?? WALL_HEIGHT) + 1e-6)
          expect(p).toBeDefined()
        }
      }
    }
  })

  it('rises under a shed’s high side, and the roof leaves that side to it', () => {
    const doc = raise(house('shed', { highEdge: 1 }), 'e')
    const top = raisedTop(doc, doc.walls.e)!
    expect(Math.min(...top.map((p) => p.top))).toBeCloseTo(under(doc, 4, 1), 9)
    const before = roofGeometry(doc.roofs.r)
    const after = roofGeometry(doc.roofs.r, WALL_HEIGHT, false, undefined, raisedRuns(doc, doc.roofs.r))
    expect(after.getAttribute('position').count).toBeLessThan(before.getAttribute('position').count)
  })

  it('keeps its own top where no roof covers it', () => {
    const doc = house()
    doc.walls.long = { ...doc.walls.e, id: 'long', a: at(4, 1.5), b: at(9, 1.5), toRoof: true }
    const top = raisedTop(doc, doc.walls.long)!
    // From x = 4.375 (the gable's end overhang) on, the wall's own top.
    expect(topLineAt(top, 4)(4)).toBeCloseTo(WALL_HEIGHT, 9)
    expect(topLineAt(top, 0.1)(0.1)).toBeGreaterThan(WALL_HEIGHT)
  })
})

describe('an opening in the raised part (SPEC v15 rule 18)', () => {
  const window = (sill: number, height: number) => ({ ...OPENING_PRESETS.windowSmall, width: 0.6, sill, height })

  it('may sit high in the raised part, its top under the wall top there', () => {
    const doc = raise(house(), 'e')
    const top = raisedTop(doc, doc.walls.e)!
    // Under the ridge the wall reaches about 4.1 m; at the window's sides a little less.
    expect(lowestTopOver(top, 1.2, 1.8)).toBeGreaterThan(3.85)
    expect(specProblem(doc, 'e', window(3.1, 0.7), 1.5)).toBeNull()
  })

  it('reads no over-limit in the raised part; one poking above the roof line still does', () => {
    const doc = raise(house(), 'e')
    addOpening(doc, 'low', 'e', 1.5, 'windowSmall')
    Object.assign(doc.openings.low, window(3.1, 0.7))
    expect(overLimit(doc, doc.openings.low)).toBeNull()
    expect(overLimitText(doc, doc.openings.low)).toBeNull()
    Object.assign(doc.openings.low, window(3.4, 0.7))
    expect(overLimit(doc, doc.openings.low)).toBeGreaterThan(3.8)
    expect(overLimitText(doc, doc.openings.low)).toMatch(/^Too tall here/)
    // Off the raise, the wall's own top rules again. v44: a new wall, as an edit makes one (a document is read as a value).
    doc.walls.e = { ...doc.walls.e }
    delete doc.walls.e.toRoof
    Object.assign(doc.openings.low, window(3.1, 0.7))
    expect(overLimit(doc, doc.openings.low)).toBe(WALL_HEIGHT)
  })

  it('is refused where it would poke above the roof line', () => {
    const doc = raise(house(), 'e')
    expect(specProblem(doc, 'e', window(3.4, 0.7), 1.5)).toMatch(/^Too tall/)
    // The same window off the raise is refused as before.
    expect(specProblem(house(), 'e', window(3.1, 0.7), 1.5)).toMatch(/^Too tall/)
  })
})
