import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { metresPerPixel, pickSnap, snapTargets } from './objectSnap'

const p = (x: number, z: number): Vec2 => ({ x, z })
const house = () => docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3] })

describe('snap targets (SPEC v11 Q4)', () => {
  it('lists wall ends, midpoints, both faces and the guide of each straight wall', () => {
    const marks = snapTargets(docWith({ n: [0, 0, 4, 0] }), 'ground').map((t) => t.mark)
    expect(marks.sort()).toEqual(['end', 'end', 'face', 'face', 'guide', 'mid'])
  })

  it('adds the corners of floors, roofs and voids on the level, and leaves out what is excluded', () => {
    const doc = house()
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [p(5, 5), p(6, 5), p(6, 6)], finish: { kind: 'wood', color: 'oak' } as never, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }
    const all = snapTargets(doc, 'ground')
    expect(all.filter((t) => t.mark === 'corner')).toHaveLength(3)
    const without = snapTargets(doc, 'ground', { exclude: new Set(['f', 'n']) })
    expect(without.some((t) => t.owner === 'f' || t.owner === 'n')).toBe(false)
  })

  it('ignores other levels', () => {
    const doc = house()
    doc.levels.push({ id: 'up', height: 3 })
    for (const wall of Object.values(doc.walls)) wall.levelId = 'up'
    expect(snapTargets(doc, 'ground')).toEqual([])
  })
})

describe('pickSnap', () => {
  const targets = snapTargets(house(), 'ground')

  it('a wall end wins over the faces and guides around it', () => {
    expect(pickSnap(p(4.05, 0.05), targets, 0.2)).toEqual({ at: p(4, 0), mark: 'end' })
  })

  it('the midpoint catches when nothing nearer does', () => {
    expect(pickSnap(p(2.02, 0.03), targets, 0.1)).toEqual({ at: p(2, 0), mark: 'mid' })
  })

  it('a face catches along its length, onto the face line', () => {
    const hit = pickSnap(p(1, 0.1), targets, 0.05)
    expect(hit?.mark).toBe('face')
    expect(hit?.at).toEqual(p(1, 0.075))
  })

  it('a guide catches past the wall end, along the wall line', () => {
    const hit = pickSnap(p(6, 0.04), targets, 0.05)
    expect(hit?.mark).toBe('guide')
    expect(hit?.at).toEqual(p(6, 0))
  })

  it('where two guides cross, that crossing wins', () => {
    // The guides of n (z = 0) and e (x = 4) cross at (4, 0), a wall end; far along both lines they also cross:
    const doc = docWith({ a: [0, 0, 1, 0], b: [5, 5, 5, 6] })
    const hit = pickSnap(p(5.03, 0.02), snapTargets(doc, 'ground'), 0.06)
    expect(hit?.at).toEqual(p(5, 0))
  })

  it('nothing in reach gives null, so the tool uses its grid', () => {
    expect(pickSnap(p(10, 10), targets, 0.3)).toBeNull()
  })
})

describe('metresPerPixel', () => {
  it('is the view height at that distance over the viewport height', () => {
    expect(metresPerPixel(10, 90, 1000)).toBeCloseTo(0.02, 9)
    expect(metresPerPixel(10, 90, 0)).toBe(0)
  })
})
