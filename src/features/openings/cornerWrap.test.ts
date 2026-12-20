// v44 (SPEC v44 F6): corner windows on their own at both ends of a window, round whole rooms, curved walls included.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcLength } from '../walls/arc'
import { chainOf, cornerCuts, cornerPairs } from './corner'
import { editOpening, editOpeningUnit, placedOf } from './edit'
import { openingParts, openingSite } from './openingModel'
import { specProblem } from './placement'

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
  height: 1.2,
  sill: 1,
})

/** A room of n equal straight walls round a circle of radius r, each wrapped end to end in one window. */
function wrapped(n: number, r = 3): HouseDoc {
  const doc = emptyDoc()
  const at = (i: number) => ({ x: r * Math.cos((2 * Math.PI * i) / n), z: r * Math.sin((2 * Math.PI * i) / n) })
  for (let i = 0; i < n; i++) {
    doc.walls[`w${i}`] = wall(`w${i}`, at(i), at(i + 1))
    const length = arcLength(doc.walls[`w${i}`])
    doc.openings[`o${i}`] = glass(`o${i}`, `w${i}`, length / 2, length)
  }
  return doc
}

beforeEach(() => {
  useHouse.setState({ doc: emptyDoc(), past: [], future: [] })
  useUI.setState({ selection: null })
})

describe('a room wrapped in windows (the v16 bug: a window pairs at both ends)', () => {
  it.each([4, 12])('joins every corner of a %d-sided room', (n) => {
    const doc = wrapped(n)
    expect(cornerPairs(doc)).toHaveLength(n)
    expect(chainOf(doc, 'o0').sort()).toEqual(Object.keys(doc.openings).sort())
    const cuts = cornerCuts(doc)
    for (const id of Object.keys(doc.openings)) expect(cuts.get(id)!.map((cut) => cut.at).sort()).toEqual([-1, 1])
  })

  it('draws a window joined at both ends with no upright frame at all', () => {
    const doc = wrapped(4)
    const opening = doc.openings.o0
    const parts = openingParts(opening, false, openingSite(doc.walls.w0, opening), cornerCuts(doc).get('o0'))
    expect(parts.filter((part) => part.material === 'frame' && part.size[1] === opening.height)).toEqual([])
    const glassParts = parts.filter((part) => part.material === 'glass')
    expect(glassParts).toHaveLength(1)
    expect(glassParts[0].slant![0]).not.toBe(0)
    expect(glassParts[0].slant![1]).not.toBe(0)
  })

  it('moves every sill of the chain when one is raised, in one undo step', () => {
    useHouse.getState().load(wrapped(4))
    const spec = placedOf(useHouse.getState().doc.openings.o2).spec
    editOpening('o2', { ...spec, sill: 1.3, height: 1 })
    const after = useHouse.getState().doc
    for (const opening of Object.values(after.openings)) expect(opening).toMatchObject({ sill: 1.3, height: 1 })
    expect(useHouse.getState().past).toHaveLength(1)
    expect(cornerPairs(after)).toHaveLength(4)
  })

  it('gives every opening of the chain the glass unit picked on one', () => {
    useHouse.getState().load(wrapped(4))
    editOpeningUnit('o1', { kind: 'double' })
    for (const opening of Object.values(useHouse.getState().doc.openings)) expect(opening.unit).toEqual({ kind: 'double' })
  })
})

describe('corners of runs and curves', () => {
  it('pairs a window that runs on across a joint at its run end on the next wall', () => {
    const doc = emptyDoc()
    doc.walls.a = wall('a', { x: 0, z: 0 }, { x: 3, z: 0 })
    doc.walls.b = wall('b', { x: 3, z: 0 }, { x: 6, z: 0 })
    doc.walls.c = wall('c', { x: 6, z: 0 }, { x: 6, z: 4 })
    // From 2 m along a, across the joint, to the corner at 6 m.
    doc.openings.x = glass('x', 'a', 4, 4)
    doc.openings.y = glass('y', 'c', 0.6, 1.2)
    expect(specProblem(doc, 'a', doc.openings.x, 4, 'x')).toBeNull()
    const pairs = cornerPairs(doc)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].members.map((m) => [m.opening.id, m.wall.id]).sort()).toEqual([
      ['x', 'b'],
      ['y', 'c'],
    ])
  })

  it('pairs a curved wall with a straight one at a corner', () => {
    const doc = emptyDoc()
    doc.walls.s = wall('s', { x: 0, z: 0 }, { x: 4, z: 0 })
    doc.walls.c = wall('c', { x: 4, z: 0 }, { x: 4, z: 4 }, { bulge: 0.4 })
    doc.openings.x = glass('x', 's', 3.4, 1.2)
    doc.openings.y = glass('y', 'c', 0.6, 1.2)
    expect(cornerPairs(doc)).toHaveLength(1)
  })
})
