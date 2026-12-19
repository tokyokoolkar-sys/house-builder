import { describe, expect, it } from 'vitest'
import { pickSnap } from '../snapping'
import { docWith } from '../walls/testDocs'
import { columnSnapTargets } from './columnSnap'

// Two walls meeting at (0, 0): n along +x, w along +z. Faces 7.5 cm either side. Column 0.2 wide.
const doc = () => docWith({ n: [0, 0, 4, 0], w: [0, 0, 0, 3] })
const targets = () => columnSnapTargets(doc(), 'ground', 0.2)

describe('column snapping (SPEC v11 Q2f)', () => {
  it('a wall end still holds the centre', () => {
    expect(pickSnap({ x: 4.05, z: 0.02 }, targets(), 0.1)).toEqual({ at: { x: 4, z: 0 }, mark: 'end' })
  })

  it('against a face, one side sits flush: the centre half a column out from the face', () => {
    const hit = pickSnap({ x: 2, z: -0.2 }, targets(), 0.1)
    expect(hit?.mark).toBe('face')
    expect(hit?.at.z).toBeCloseTo(-0.175, 9)
    expect(hit?.at.x).toBeCloseTo(2, 9)
  })

  it('at the outer corner, both sides sit flush', () => {
    const hit = pickSnap({ x: -0.15, z: -0.16 }, targets(), 0.1)
    expect(hit?.at.x).toBeCloseTo(-0.175, 9)
    expect(hit?.at.z).toBeCloseTo(-0.175, 9)
  })

  it('in the inside corner too', () => {
    const hit = pickSnap({ x: 0.16, z: 0.2 }, targets(), 0.1)
    expect(hit?.at.x).toBeCloseTo(0.175, 9)
    expect(hit?.at.z).toBeCloseTo(0.175, 9)
  })
})

describe('v42 S3: a column upstairs', () => {
  it('catches the ends and faces of the walls below as the level’s own', () => {
    const d = doc()
    d.levels.push({ id: 'up', height: 3 })
    expect(pickSnap({ x: 4.02, z: 0.01 }, columnSnapTargets(d, 'up', 0.2), 0.06)).toEqual({ at: { x: 4, z: 0 }, mark: 'end' })
    const face = pickSnap({ x: 2, z: 0.16 }, columnSnapTargets(d, 'up', 0.2), 0.06)
    expect(face?.mark).toBe('face')
  })
})
