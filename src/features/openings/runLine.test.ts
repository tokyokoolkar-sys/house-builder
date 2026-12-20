// v44 (SPEC v44 D2, D3): an opening drawn along its run's line, and its corner cuts in that line's frame.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { arcLength, pointAt } from '../walls/arc'
import { bentOpeningParts } from './bentOpening'
import { cornerCuts } from './corner'
import { openingParts, openingSite } from './openingModel'
import { isStraightRun, openingLine, runLine, wallLine } from './runLine'
import { standingOf } from './runs'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
const wall = (id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall => ({ id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch })
const glass = (id: string, wallId: string, offset: number, width: number): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  width,
})
const runOf = (doc: HouseDoc, id: string) => standingOf(doc, doc.openings[id]).runs[0]
const close = (p: Vec2, q: Vec2) => expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(1e-9)

// A straight wall, then one running the other way on its line, then a curve carrying on smoothly out of it.
function line3(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.a = wall('a', { x: 0, z: 0 }, { x: 3, z: 0 })
  doc.walls.b = wall('b', { x: 6, z: 0 }, { x: 3, z: 0 })
  return doc
}

describe('the line of a run', () => {
  it('is its own wall\'s line, the same object, for an opening on one wall', () => {
    const doc = line3()
    doc.openings.o = glass('o', 'a', 1.5, 1)
    const drawn = openingLine(doc, doc.openings.o)!
    expect(drawn.line).toBe(wallLine(doc.walls.a))
    expect(drawn.straight).toBe(true)
  })

  it('runs on along a reversed wall, straight, its stations each joint once', () => {
    const doc = line3()
    doc.openings.o = glass('o', 'a', 3, 2)
    const run = runOf(doc, 'o')
    expect(run.map((seg) => [seg.wall.id, seg.reversed])).toEqual([['a', false], ['b', true]])
    expect(isStraightRun(run)).toBe(true)
    const line = runLine(run)
    close(line.pointAt(4), { x: 4, z: 0 })
    close(line.tangentAt(4), { x: 1, z: 0 })
    close(line.leftNormalAt(4), wallLine(doc.walls.a).leftNormalAt(1))
    expect(line.stations(2, 4)).toEqual([2, 3, 4])
    // The same object while the run's walls are.
    expect(openingLine(doc, doc.openings.o)).toBe(openingLine({ ...doc, openings: { ...doc.openings } }, doc.openings.o))
  })

  it('is its own straight wall\'s line for a window ending within the margin of a curve it does not reach', () => {
    const doc = emptyDoc()
    doc.walls.s = wall('s', { x: -3, z: 0 }, { x: 0, z: 0 })
    doc.walls.c = wall('c', { x: 0, z: 0 }, { x: 0, z: -4 }, { bulge: -2 })
    // From 1.05 to 2.95 m along s: 5 cm short of the joint, which the run is read past.
    doc.openings.o = glass('o', 's', 2, 1.9)
    expect(runOf(doc, 'o').map((seg) => seg.wall.id)).toEqual(['s', 'c'])
    const drawn = openingLine(doc, doc.openings.o)!
    expect(drawn.line).toBe(wallLine(doc.walls.s))
    expect(drawn.straight).toBe(true)
  })

  it('follows a curve the run carries on into, sampled at the curve\'s own stations', () => {
    const doc = emptyDoc()
    doc.walls.s = wall('s', { x: -3, z: 0 }, { x: 0, z: 0 })
    // A half circle of radius 2 about (0, -2) from the origin, leaving it along +x (its bulge, the sagitta, 2 m).
    doc.walls.c = wall('c', { x: 0, z: 0 }, { x: 0, z: -4 }, { bulge: -2 })
    const c = doc.walls.c
    // Make sure the curve leaves the joint along +x, carrying on.
    const ahead = pointAt(c, 0.01)
    expect(ahead.x).toBeGreaterThan(0)
    doc.openings.o = glass('o', 's', 3, 2)
    const run = runOf(doc, 'o')
    expect(run.map((seg) => seg.wall.id)).toEqual(['s', 'c'])
    expect(isStraightRun(run)).toBe(false)
    const line = runLine(run)
    close(line.pointAt(3 + 0.7), pointAt(c, 0.7))
    const stations = line.stations(2, 4)
    expect(stations[0]).toBe(2)
    expect(stations.at(-1)).toBe(4)
    expect(stations).toContain(3)
    expect(stations.length).toBeGreaterThan(3)
    expect(arcLength(c)).toBeGreaterThan(1)
  })
})

describe('drawn along the run', () => {
  it('lays a window across a straight split exactly as on one wall', () => {
    const doc = line3()
    doc.openings.o = glass('o', 'a', 3, 2)
    const drawn = openingLine(doc, doc.openings.o)!
    expect(drawn.straight).toBe(true)
    const one = emptyDoc()
    one.walls.a = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 })
    const o = doc.openings.o
    expect(openingParts(o, o.flip, openingSite(doc.walls.a, o))).toEqual(openingParts(o, o.flip, openingSite(one.walls.a, o)))
  })

  it('bends a window round the curve it runs onto, its glass on the wall\'s line', () => {
    const doc = emptyDoc()
    doc.walls.s = wall('s', { x: -3, z: 0 }, { x: 0, z: 0 })
    doc.walls.c = wall('c', { x: 0, z: 0 }, { x: 0, z: -4 }, { bulge: -2 })
    doc.openings.o = glass('o', 's', 2.8, 2.4)
    const o = doc.openings.o
    const { line } = openingLine(doc, o)!
    const site = openingSite(doc.walls.s, o)
    const parts = bentOpeningParts(line, o, o.offset, site, o.flip)
    const pane = parts.find((part) => part.material === 'glass')!
    // Every vertex of the pane is within its depth of the run's line: on the straight wall or round the curve.
    const xs = []
    for (let i = 0; i < pane.positions.length; i += 3) {
      const [x, , z] = pane.positions.slice(i, i + 3)
      xs.push(x)
      const offLine = x <= 0 ? Math.abs(z) : Math.abs(Math.hypot(x, z + 2) - 2)
      expect(offLine).toBeLessThan(0.06)
    }
    // It reaches about 1 m past the joint, round the curve: on a straight line it would be 24 cm off it there.
    expect(Math.max(...xs)).toBeGreaterThan(0.9)
  })
})

describe('corner cuts in the frame the opening is drawn in', () => {
  // a, then b running the other way on its line, then a corner into c: a window on a running onto b pairs with one on c.
  function corner(): HouseDoc {
    const doc = line3()
    doc.walls.c = wall('c', { x: 6, z: 0 }, { x: 6, z: 4 })
    doc.openings.x = glass('x', 'a', 4.5, 3)
    doc.openings.y = glass('y', 'c', 0.6, 1.2)
    return doc
  }

  it('gives the cut on the reversed wall in the anchor\'s frame: the same as on one wall to the corner', () => {
    const doc = corner()
    const one = emptyDoc()
    one.walls.a = wall('a', { x: 0, z: 0 }, { x: 6, z: 0 })
    one.walls.c = doc.walls.c
    one.openings = { x: doc.openings.x, y: doc.openings.y }
    const [cut] = cornerCuts(doc).get('x')!
    const [plain] = cornerCuts(one).get('x')!
    expect(cut.at).toBe(1)
    for (const key of ['x', 'z', 'slope', 'fitDepth'] as const) expect(cut[key]).toBeCloseTo(plain[key]!, 9)
  })

  it('meets a curved half on the same mitre as its straight twin (SPEC v44 D3)', () => {
    const doc = emptyDoc()
    doc.walls.s = wall('s', { x: 0, z: 0 }, { x: 4, z: 0 })
    doc.walls.c = wall('c', { x: 4, z: 0 }, { x: 4, z: 4 }, { bulge: 0.4 })
    doc.openings.x = glass('x', 's', 3.4, 1.2)
    doc.openings.y = glass('y', 'c', 0.6, 1.2)
    const cuts = cornerCuts(doc)
    const [cx] = cuts.get('x')!
    // x stands on a straight wall along +x, its local z towards +z: the mitre is X = 3.4 + cut.x + slope (Z - cut.z).
    const side = (X: number, Z: number) => X - (3.4 + cx.x + cx.slope * (Z - cx.z))
    const y = doc.openings.y
    const { line } = openingLine(doc, y)!
    const parts = bentOpeningParts(line, y, y.offset, openingSite(doc.walls.c, y), y.flip, cuts.get('y'))
    const pane = parts.find((part) => part.material === 'glass')!
    const sides: number[] = []
    for (let i = 0; i < pane.positions.length; i += 3) sides.push(side(pane.positions[i], pane.positions[i + 2]))
    // All of the curved half's pane is on one side of the mitre, and its end lies on it, to a millimetre.
    const sign = Math.sign(sides.reduce((p, q) => p + q, 0))
    for (const d of sides) expect(d * sign).toBeGreaterThan(-1e-3)
    expect(Math.min(...sides.map(Math.abs))).toBeLessThan(1e-3)
    // Its jamb at the corner is left out: no frame part stands at the corner end.
    expect(parts.filter((part) => part.material === 'frame').length).toBeLessThan(bentOpeningParts(line, y, y.offset, openingSite(doc.walls.c, y), y.flip).filter((part) => part.material === 'frame').length)
  })
})
