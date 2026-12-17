// v38 (SPEC v38 rule 11): which faces a wrap runs through.
import { describe, expect, it } from 'vitest'
import type { HouseDoc, Side } from '../../../core/types'
import { docWith, type Ends } from '../../walls/testDocs'
import { wrapChain, type WrapFace } from './chain'

const face = (wallId: string, side: Side, back = false): WrapFace => ({ wallId, side, back })
const anyFace: (face: WrapFace) => boolean = () => true
const chainOf = (doc: HouseDoc, start: WrapFace | { wallId: string; side: Side }, canJoin = anyFace) =>
  wrapChain(doc, { wallId: start.wallId, side: start.side }, canJoin)

const BOX: Record<string, Ends> = { w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] }

describe('wrapChain (SPEC v38 rule 11)', () => {
  it('runs on round an L, keeping the face on the same side of the line walked', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3] })
    expect(chainOf(doc, face('w', 'left'))).toEqual({ faces: [face('w', 'left'), face('v', 'left')], closed: false })
    expect(chainOf(doc, face('w', 'right'))).toEqual({ faces: [face('w', 'right'), face('v', 'right')], closed: false })
  })

  it('a wall drawn the other way is walked back, on its other side', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 3, 4, 0] })
    expect(chainOf(doc, face('w', 'left')).faces).toEqual([face('w', 'left'), face('v', 'right', true)])
    // Started from that wall, the walk runs its own way (a → b), so the other wall is the one walked back.
    expect(chainOf(doc, face('v', 'right')).faces).toEqual([face('v', 'right'), face('w', 'left', true)])
  })

  it('an open chain starts at its free end, whichever face it was started from', () => {
    const doc = docWith({ u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] })
    const expected = [face('u1', 'right'), face('u2', 'right'), face('u3', 'right')]
    for (const id of ['u1', 'u2', 'u3']) expect(chainOf(doc, face(id, 'right'))).toEqual({ faces: expected, closed: false })
  })

  it('a closed ring wraps all round, its seam at the start of the wall it was started from', () => {
    const doc = docWith(BOX)
    expect(chainOf(doc, face('w1', 'right'))).toEqual({
      faces: [face('w1', 'right'), face('w2', 'right'), face('w3', 'right'), face('w4', 'right')],
      closed: true,
    })
    expect(chainOf(doc, face('w3', 'left'))).toEqual({
      faces: [face('w3', 'left'), face('w4', 'left'), face('w1', 'left'), face('w2', 'left')],
      closed: true,
    })
  })

  it('two walls sharing both ends make a ring of two', () => {
    const doc = docWith({ s: [0, 0, 4, 0], c: [4, 0, 0, 0] })
    doc.walls.c.bulge = 1.5
    expect(chainOf(doc, face('s', 'left'))).toEqual({ faces: [face('s', 'left'), face('c', 'left')], closed: true })
  })

  it('stops at a T: three walls at a node', () => {
    const doc = docWith({ ...BOX, t: [4, 4, 6, 6] })
    expect(chainOf(doc, face('w1', 'right'))).toEqual({
      faces: [face('w3', 'right'), face('w4', 'right'), face('w1', 'right'), face('w2', 'right')],
      closed: false,
    })
  })

  it('stops at an end on another wall’s middle', () => {
    // m passes through the corner (4, 4) without being split there.
    const doc = docWith({ ...BOX, m: [2, 6, 6, 2] })
    expect(chainOf(doc, face('w1', 'right'))).toEqual({
      faces: [face('w3', 'right'), face('w4', 'right'), face('w1', 'right'), face('w2', 'right')],
      closed: false,
    })
    // A wall that only comes near the node leaves the ring whole.
    const near = docWith({ ...BOX, m: [2, 6.01, 6, 2.01] })
    expect(chainOf(near, face('w1', 'right')).closed).toBe(true)
  })

  it('judges a node the same from either wall: a tall wall meets the level it rises into', () => {
    // t rises from the ground into the first level, where x ends at the node t shares with g.
    const doc = docWith({ g: [0, 0, 4, 0], t: [4, 0, 4, 3], x: [4, 0, 8, 0] })
    doc.levels.push({ id: 'first', height: 3 } as HouseDoc['levels'][number])
    doc.walls.t.heightTo = 'first'
    doc.walls.x.levelId = 'first'
    expect(chainOf(doc, face('g', 'left')).faces).toEqual([face('g', 'left')])
    expect(chainOf(doc, face('t', 'left')).faces).toEqual([face('t', 'left')])
    // And a wall up there passing through the node in its middle.
    doc.walls.x = { ...doc.walls.x, a: { x: 2, z: -2 }, b: { x: 6, z: 2 } }
    expect(chainOf(doc, face('g', 'left')).faces).toEqual([face('g', 'left')])
    expect(chainOf(doc, face('t', 'left')).faces).toEqual([face('t', 'left')])
  })

  it('an end that only comes near a node is no T', () => {
    const doc = docWith({ ...BOX, e: [4.00005, 4, 7, 7] })
    expect(chainOf(doc, face('w1', 'right')).closed).toBe(true)
  })

  it('stops at a wall standing at another base (bottoms differing over 1 mm)', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3], x: [4, 3, 0, 3] })
    doc.walls.x.base = 0.3
    expect(chainOf(doc, face('w', 'left')).faces).toEqual([face('w', 'left'), face('v', 'left')])
    doc.walls.x.base = 0.0009
    expect(chainOf(doc, face('w', 'left')).faces).toEqual([face('w', 'left'), face('v', 'left'), face('x', 'left')])
    doc.walls.w.base = 0.0011
    delete doc.walls.x.base
    expect(chainOf(doc, face('v', 'left')).faces).toEqual([face('v', 'left'), face('x', 'left')])
  })

  it('stops at another level', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3] })
    doc.levels.push({ id: 'first', height: 3 } as HouseDoc['levels'][number])
    doc.walls.v.levelId = 'first'
    expect(chainOf(doc, face('w', 'left')).faces).toEqual([face('w', 'left')])
  })

  it('stops at a face that may not join (one already in another wrap)', () => {
    const doc = docWith(BOX)
    const taken = (f: WrapFace) => f.wallId !== 'w3'
    expect(chainOf(doc, face('w1', 'right'), taken)).toEqual({
      faces: [face('w4', 'right'), face('w1', 'right'), face('w2', 'right')],
      closed: false,
    })
    // The face it starts from is asked too: none when it may not join.
    expect(chainOf(doc, face('w3', 'right'), taken)).toEqual({ faces: [], closed: false })
  })

  it('goes through curved walls and angled joints', () => {
    const doc = docWith({ s: [0, 0, 4, 0], c: [4, 0, 8, 0], d: [8, 0, 10, 3] })
    doc.walls.c.bulge = -1
    expect(chainOf(doc, face('c', 'left')).faces).toEqual([face('s', 'left'), face('c', 'left'), face('d', 'left')])
  })

  it('a missing wall has no chain', () => {
    expect(chainOf(docWith({}), face('gone', 'left'))).toEqual({ faces: [], closed: false })
  })
})
