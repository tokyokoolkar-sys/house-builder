// v46 (SPEC v46 rule 27): what must not move. Taken from main b50ea4b before any v46 change: with no Smooth point and
// Smooth blend off, every drawn floor's outline and drawn outline, every roof's geometry and every flat roof's slab
// outline, in the public reference houses and the big test house. Outlines are kept point by point (to 1e-7 m); a roof's
// geometry as its vertex count and, over its positions, the sum, the sum of squares and a sum weighted by place (so a
// vertex moved, or two swapped, shows); compared to 1e-6. GOLDEN_WRITE=1 writes the file instead, only ever from the
// code the file pins.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { bigHouse } from '../../dev/bigHouse'
import { referenceHouses } from '../../dev/referenceHouses'
import { docWith, type Ends } from '../walls/testDocs'
import { roofGeometry } from '../roofs/roofGeometry'
import { flatRoofOutline } from '../roofs/surface'
import { floorOutline, isFloorOutline } from './floorOutline'
import { drawnOutline } from './flush'

const FILE = new URL('./__golden__/v46.json', import.meta.url)
const WRITE = process.env.GOLDEN_WRITE === '1'

type Points = [number, number][]
interface RoofDigest {
  count: number
  sum: number
  squares: number
  placed: number
}
interface HouseGolden {
  floors: Record<string, { outline: Points; drawn: Points; valid: boolean }>
  roofs: Record<string, { geometry: RoofDigest; flat?: Points }>
}

const round = (v: number) => Math.round(v * 1e7) / 1e7 + 0
const points = (ring: readonly Vec2[]): Points => ring.map((p) => [round(p.x), round(p.z)])

function digest(positions: ArrayLike<number>): RoofDigest {
  let sum = 0
  let squares = 0
  let placed = 0
  for (let i = 0; i < positions.length; i++) {
    const v = positions[i]
    sum += v
    squares += v * v
    placed += v * Math.sin(i * 0.7 + 1)
  }
  return { count: positions.length / 3, sum, squares, placed }
}

function goldenOf(doc: HouseDoc): HouseGolden {
  const floors: HouseGolden['floors'] = {}
  for (const floor of Object.values(doc.floors)) {
    floors[floor.id] = { outline: points(floorOutline(floor)), drawn: points(drawnOutline(doc, floor)), valid: isFloorOutline(floor) }
  }
  const roofs: HouseGolden['roofs'] = {}
  for (const roof of Object.values(doc.roofs)) {
    const geometry = roofGeometry(roof)
    const position = geometry.getAttribute('position')
    roofs[roof.id] = { geometry: digest(position ? (position.array as ArrayLike<number>) : []), ...(roof.style === 'flat' ? { flat: points(flatRoofOutline(doc, roof)) } : {}) }
    geometry.dispose()
  }
  return { floors, roofs }
}

const P = (x: number, z: number): Vec2 => ({ x, z })
const floorOf = (id: string, levelId: string, nodes: Vec2[], more: Partial<FloorShape> = {}): FloorShape => ({
  id,
  levelId,
  nodes,
  finish: { kind: 'oak', color: '#b98a5e' },
  height: 0,
  sideFinish: { kind: 'plaster', color: 'chalk' },
  ...more,
})

/**
 * Cases the reference houses lack: a 6 x 4 m room on the ground and over it on 'l1'; a terrace carrying on its walls
 * and a floor beside it (v43 W4), a curved path, a platform, a floor over the room and a balcony reaching over the walls
 * below (v42 F2), and a flat roof with uneven overhangs and one curved edge.
 */
function cases(): HouseDoc {
  const room: Record<string, Ends> = { s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] }
  const doc = docWith({ ...room, ...Object.fromEntries(Object.entries(room).map(([id, ends]) => [`u${id}`, ends])) })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  for (const id of Object.keys(room)) doc.walls[`u${id}`].levelId = 'l1'
  const floors = [
    floorOf('terrace', 'ground', [P(6, 0), P(9, 0), P(9, 4), P(6, 4)]),
    floorOf('beside', 'ground', [P(9, 0.5), P(11, 0.5), P(11, 3.5), P(9, 3.5)]),
    floorOf('path', 'ground', [P(0, -1), P(6, -1), P(6, -2.5), P(0, -2.5)], { bulges: [0.6, 0, -0.6, 0] }),
    floorOf('platform', 'ground', [P(1, 1), P(3, 1), P(3, 3), P(1, 3)], { height: 0.3 }),
    floorOf('upper', 'l1', [P(0, 0), P(6, 0), P(6, 4), P(0, 4)]),
    floorOf('balcony', 'l1', [P(6, 0), P(8, 0), P(8, 4), P(6, 4)]),
  ]
  for (const f of floors) doc.floors[f.id] = f
  const template = Object.values(referenceHouses()['glass-box'].roofs)[0]
  const roof: RoofShape = { ...template, id: 'flat', levelId: 'l1', style: 'flat', nodes: [P(0, 0), P(6, 0), P(6, 4), P(0, 4)], bulges: [0, 0.5, 0, 0], overhangs: [0.3, 0, 0.5, 0.1], dormers: undefined }
  doc.roofs = { flat: roof }
  return doc
}

const houses = (): Record<string, HouseDoc> => ({ ...referenceHouses(), big: bigHouse(), cases: cases() })

describe('v46 golden: no Smooth point, Smooth blend off, draws as main did', () => {
  const now = Object.fromEntries(Object.entries(houses()).map(([name, doc]) => [name, goldenOf(doc)]))
  if (WRITE) {
    writeFileSync(FILE, JSON.stringify(now))
    it('wrote the golden file', () => expect(existsSync(FILE)).toBe(true))
    return
  }
  const pinned = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, HouseGolden>

  it('covers the same houses, floors and roofs', () => {
    expect(Object.keys(now).sort()).toEqual(Object.keys(pinned).sort())
    for (const name of Object.keys(pinned)) {
      expect(Object.keys(now[name].floors).sort()).toEqual(Object.keys(pinned[name].floors).sort())
      expect(Object.keys(now[name].roofs).sort()).toEqual(Object.keys(pinned[name].roofs).sort())
    }
  })

  for (const name of Object.keys(pinned)) {
    it(`${name}: every floor's outline and drawn outline, point by point`, () => {
      for (const [id, floor] of Object.entries(pinned[name].floors)) expect(now[name].floors[id], `${name} floor ${id}`).toEqual(floor)
    })
    it(`${name}: every roof's geometry and every flat roof's slab outline`, () => {
      for (const [id, roof] of Object.entries(pinned[name].roofs)) {
        const got = now[name].roofs[id]
        expect(got.flat, `${name} roof ${id} slab outline`).toEqual(roof.flat)
        expect(got.geometry.count, `${name} roof ${id} vertices`).toBe(roof.geometry.count)
        for (const key of ['sum', 'squares', 'placed'] as const) {
          expect(Math.abs(got.geometry[key] - roof.geometry[key]), `${name} roof ${id} ${key}`).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(roof.geometry[key])))
        }
      }
    })
  }
})
