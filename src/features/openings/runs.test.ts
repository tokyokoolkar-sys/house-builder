// v44 (SPEC v44 F1, F2): where an opening stands, along its run and up through floors, and the part each wall cuts.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS, SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { pointAt } from '../walls/arc'
import { carriersOn, holesOf, holesOn, jointAt, runPoint, standingOf } from './runs'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
function wall(doc: HouseDoc, id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall {
  doc.walls[id] = { id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch }
  return doc.walls[id]
}
const glass = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, ...patch })
function opening(doc: HouseDoc, id: string, wallId: string, offset: number, spec: OpeningSpec, patch: Partial<Opening> = {}): Opening {
  doc.openings[id] = {
    id,
    wallId,
    offset,
    flip: false,
    frame: { kind: 'painted', color: '#ffffff' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(spec),
    ...patch,
  }
  return doc.openings[id]
}
const close = (p: Vec2, q: Vec2) => {
  expect(p.x).toBeCloseTo(q.x, 9)
  expect(p.z).toBeCloseTo(q.z, 9)
}

// Two 4 m walls on one line along +x, meeting at (4, 0).
function line(reversed = false): HouseDoc {
  const doc = emptyDoc()
  wall(doc, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
  if (reversed) wall(doc, 'w2', { x: 8, z: 0 }, { x: 4, z: 0 })
  else wall(doc, 'w2', { x: 4, z: 0 }, { x: 8, z: 0 })
  return doc
}

describe('carrying on across a joint', () => {
  it('two walls on one line carry on, either way round; a free end does not', () => {
    for (const reversed of [false, true]) {
      const doc = line(reversed)
      expect(jointAt(doc, doc.walls.w1, 1).kind).toBe('on')
      expect(jointAt(doc, doc.walls.w1, 0).kind).toBe('free')
    }
  })

  it('a turn over 1 degree is a bend, under it carries on', () => {
    const turned = (degrees: number) => {
      const doc = emptyDoc()
      wall(doc, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
      const t = (degrees * Math.PI) / 180
      wall(doc, 'w2', { x: 4, z: 0 }, { x: 4 + 4 * Math.cos(t), z: 4 * Math.sin(t) })
      return jointAt(doc, doc.walls.w1, 1).kind
    }
    expect(turned(0.9)).toBe('on')
    expect(turned(1.1)).toBe('bend')
    expect(turned(90)).toBe('bend')
  })

  it('a third wall at the joint, another body or another bottom stops it', () => {
    const third = line()
    wall(third, 't', { x: 4, z: 0 }, { x: 4, z: 3 })
    expect(jointAt(third, third.walls.w1, 1).kind).toBe('third')
    const thick = line()
    thick.walls.w2.thickness = 0.3
    expect(jointAt(thick, thick.walls.w1, 1).kind).toBe('body')
    // An offset line read facing the same way is the same body; on a wall running the other way it is negated.
    const offset = line(true)
    offset.walls.w1.offset = 0.05
    offset.walls.w2.offset = -0.05
    expect(jointAt(offset, offset.walls.w1, 1).kind).toBe('on')
    offset.walls.w2.offset = 0.05
    expect(jointAt(offset, offset.walls.w1, 1).kind).toBe('body')
    const raised = line()
    raised.walls.w2.base = 0.5
    expect(jointAt(raised, raised.walls.w1, 1).kind).toBe('bottom')
  })
})

describe('the run under an opening and its holes', () => {
  it('a window across the joint is cut by both walls, each in its own frame', () => {
    const doc = line()
    const o = opening(doc, 'o', 'w1', 4, glass({ width: 2 }))
    const { carriers, past } = standingOf(doc, o)
    expect(past).toEqual([null, null])
    expect(carriers.map((c) => [c.wall.id, c.from, c.to])).toEqual([
      ['w1', 3, 4],
      ['w2', 0, 1],
    ])
    expect(holesOf(doc, 'w1')).toEqual([o])
    const [onW2] = holesOf(doc, 'w2')
    expect(onW2).toMatchObject({ wallId: 'w2', offset: 0, width: 2, sill: 1.2, flip: false })
  })

  it('on a wall running the other way the hole is mirrored, its flip and depth side swapped, at the same world points', () => {
    const doc = line(true)
    const o = opening(doc, 'o', 'w1', 3.5, glass({ width: 2 }), { depth: 'left', flip: false })
    const { carriers, runs } = standingOf(doc, o)
    const [, onW2] = carriers
    expect(onW2).toMatchObject({ from: 3.5, to: 4, reversed: true })
    expect(onW2.hole).toMatchObject({ wallId: 'w2', offset: 4.5, depth: 'right', flip: true })
    // The span's ends and centre, read on w2's own frame, land where the run puts them.
    for (const [own, run] of [
      [4.5, 3.5],
      [4.5 - 1, 4.5],
      [4.5 + 1, 2.5],
    ]) close(pointAt(doc.walls.w2, own), runPoint(runs[0], run)!.point)
  })

  it('a span past a free end, a bend or a third wall stops there, and says why', () => {
    const free = emptyDoc()
    wall(free, 'w1', { x: 0, z: 0 }, { x: 4, z: 0 })
    expect(standingOf(free, opening(free, 'o', 'w1', 3.5, glass({ width: 2 }))).past).toEqual([null, 'free'])
    const third = line()
    wall(third, 't', { x: 4, z: 0 }, { x: 4, z: 3 })
    const { past, carriers } = standingOf(third, opening(third, 'o', 'w1', 3.5, glass({ width: 2 })))
    expect(past).toEqual([null, 'third'])
    expect(carriers.map((c) => c.wall.id)).toEqual(['w1'])
  })

  it('an arch or a round opening never runs on past its own wall', () => {
    const doc = line()
    const arch = opening(doc, 'o', 'w1', 3.5, glass({ width: 2, shape: 'arch', rise: 0.4 }))
    const { carriers, past } = standingOf(doc, arch)
    expect(carriers.map((c) => c.wall.id)).toEqual(['w1'])
    expect(past).toEqual([null, 'free'])
  })

  it('a window round a circle of two half walls crosses each joint; one longer than the circle stops where it began', () => {
    const doc = emptyDoc()
    wall(doc, 'c1', { x: -2, z: 0 }, { x: 2, z: 0 }, { bulge: 2 })
    wall(doc, 'c2', { x: 2, z: 0 }, { x: -2, z: 0 }, { bulge: 2 })
    const half = 2 * Math.PI
    const o = opening(doc, 'o', 'c1', half, glass({ width: 2 }))
    expect(standingOf(doc, o).carriers.map((c) => c.wall.id)).toEqual(['c1', 'c2'])
    expect(holesOf(doc, 'c2')[0].offset).toBeCloseTo(0, 9)
    const wrap = opening(doc, 'w', 'c1', half / 2, glass({ width: 20 }))
    expect(standingOf(doc, wrap).past.some((stop) => stop === 'loop')).toBe(true)
  })

  it('holesOn gives each opening on one wall as it is, and is the same map until the document changes', () => {
    const doc = line()
    const a = opening(doc, 'a', 'w1', 2, glass())
    const b = opening(doc, 'b', 'w2', 2, glass())
    const holes = holesOn(doc)
    expect(holes.get('w1')![0]).toBe(a)
    expect(holes.get('w2')![0]).toBe(b)
    expect(holesOn(doc)).toBe(holes)
    expect(carriersOn({ ...doc, openings: { ...doc.openings } })).not.toBe(carriersOn(doc))
  })
})

// A 6 m wall on the ground (3 m) and one on the same line on the level above, its floor a slab higher.
function storeys(patch: Partial<Wall> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  wall(doc, 'g', { x: 0, z: 0 }, { x: 6, z: 0 })
  wall(doc, 'u', { x: 0, z: 0 }, { x: 6, z: 0 }, { levelId: 'l1', ...patch })
  return doc
}

describe('up through a floor', () => {
  it('a window whose head is above its wall carries on onto the wall above, its sill there below that floor', () => {
    const doc = storeys()
    const o = opening(doc, 'o', 'g', 3, glass({ sill: 1, height: 3.5, width: 2 }))
    const { carriers, topLimit, inFloor } = standingOf(doc, o)
    expect(carriers.map((c) => [c.wall.id, c.storey])).toEqual([
      ['g', 0],
      ['u', 1],
    ])
    expect(carriers[1].hole.sill).toBeCloseTo(1 - 3 - SLAB_THICKNESS, 9)
    expect(topLimit).toBeCloseTo(3 + SLAB_THICKNESS + 3, 9)
    expect(inFloor).toBe(false)
  })

  it('a wall above running the other way takes it too, mirrored', () => {
    const doc = storeys({ a: { x: 6, z: 0 }, b: { x: 0, z: 0 } })
    const o = opening(doc, 'o', 'g', 2, glass({ sill: 1, height: 3.5, width: 2 }))
    const [, up] = standingOf(doc, o).carriers
    expect(up).toMatchObject({ reversed: true, from: 3, to: 5 })
    expect(up.hole.offset).toBeCloseTo(4, 9)
  })

  it('a head or a sill inside the floor band is marked', () => {
    const doc = storeys()
    expect(standingOf(doc, opening(doc, 'o', 'g', 3, glass({ sill: 1, height: 2.1 }))).inFloor).toBe(true)
    expect(standingOf(doc, opening(doc, 'p', 'g', 3, glass({ sill: 1, height: 2 }))).inFloor).toBe(false)
    expect(standingOf(doc, opening(doc, 'q', 'g', 3, glass({ sill: 3.1, height: 1 }))).inFloor).toBe(true)
  })

  it('stays on its storey under a wall above that is off its line, raised, or another body, and when it is a door', () => {
    const cases: Partial<Wall>[] = [{ a: { x: 0, z: 0.5 }, b: { x: 6, z: 0.5 } }, { base: 0.4 }, { thickness: 0.3 }]
    for (const patch of cases) {
      const doc = storeys(patch)
      const o = opening(doc, 'o', 'g', 3, glass({ sill: 1, height: 3.5 }))
      expect(standingOf(doc, o).carriers.map((c) => c.wall.id)).toEqual(['g'])
      expect(standingOf(doc, o).topLimit).toBe(3)
    }
    const low = storeys()
    low.levels[0].height = 2.4
    const door = opening(low, 'd', 'g', 3, { ...OPENING_PRESETS.door, height: 2.5 })
    expect(standingOf(low, door).carriers.map((c) => c.wall.id)).toEqual(['g'])
  })

  it('a wall below that is not its level height (a tall wall) does not pass a window up', () => {
    const doc = storeys()
    doc.walls.g.height = 4
    const o = opening(doc, 'o', 'g', 3, glass({ sill: 1, height: 2.9 }))
    expect(standingOf(doc, o).carriers.map((c) => c.wall.id)).toEqual(['g'])
    expect(standingOf(doc, o).topLimit).toBe(4)
  })
})
