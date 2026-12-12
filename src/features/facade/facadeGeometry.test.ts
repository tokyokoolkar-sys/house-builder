import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Facade, HouseDoc, Side, Wall } from '../../core/types'
import { arcOf } from '../walls/arc'
import { wallSides } from '../../core/wallFaces'
import { addOpening, docWith } from '../walls/testDocs'
import { facadeMembers, facadeRuns, facadeWalkerBoxes } from './facadeGeometry'

const finish = DEFAULT_FINISH.frame('classic')
const louvreV: Facade = { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish }

/** Gives one face of the wall its layer. */
function withFacade(doc: HouseDoc, id: string, side: Side, facade: Facade): Wall {
  const wall = doc.walls[id]
  wall.facade = { [side]: facade }
  return wall
}

/** The distance of a plan point from the wall's line, along its left normal (positive = left). */
function leftDistance(wall: Wall, p: { x: number; z: number }): number {
  const dx = wall.b.x - wall.a.x
  const dz = wall.b.z - wall.a.z
  const len = Math.hypot(dx, dz)
  return ((p.x - wall.a.x) * dz - (p.z - wall.a.z) * dx) / len * -1
}

describe('facadeMembers (SPEC v16 rule 13)', () => {
  it('a 4 m louvred wall gives one fin every spacing, half a spacing from the start', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    withFacade(doc, 'w', 'left', louvreV)
    const fins = facadeMembers(doc, doc.walls.w, 'left').filter((m) => m.kind === 'fin')
    // Centres at 0.075 + k * 0.15 with the whole fin inside 0..4: k = 0..26 (the last centre at 3.975).
    expect(fins).toHaveLength(27)
    const first = fins[0].corners
    const along = (p: { x: number }) => p.x
    expect(along(first[0])).toBeCloseTo(0.05, 9)
    expect(along(first[1])).toBeCloseTo(0.1, 9)
    expect(along(fins[26].corners[1])).toBeCloseTo(4, 9)
  })

  it('a fin is size wide and stands from the layer back to gap + depth, the full wall height', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.height = undefined
    withFacade(doc, 'w', 'left', louvreV)
    const fin = facadeMembers(doc, doc.walls.w, 'left')[0]
    expect(fin.y0).toBe(0)
    expect(fin.y1).toBeCloseTo(3, 9)
    // The layer's back is gap beyond the face, its front gap + depth beyond the face.
    const face = wallSides(doc.walls.w).left
    expect(Math.abs(leftDistance(doc.walls.w, fin.corners[2]))).toBeCloseTo(face + 0.05 + 0.1, 6)
    expect(Math.abs(leftDistance(doc.walls.w, fin.corners[0]))).toBeCloseTo(face + 0.05, 6)
  })

  it('a window 1.2 x 1.2 at sill 0.9 offset 2: no fin inside its clear rectangle, fins above and below it', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'o', 'w', 2, 'windowSmall')
    Object.assign(doc.openings.o, { width: 1.2, height: 1.2, sill: 0.9 })
    withFacade(doc, 'w', 'left', louvreV)
    const fins = facadeMembers(doc, doc.walls.w, 'left')
    const clear = { s0: 2 - 0.6 - 0.05, s1: 2 + 0.6 + 0.05, y0: 0.9 - 0.05, y1: 0.9 + 1.2 + 0.05 }
    for (const fin of fins) {
      const s0 = fin.corners[0].x
      const s1 = fin.corners[1].x
      const overlapsS = s1 > clear.s0 && s0 < clear.s1
      const overlapsY = fin.y1 > clear.y0 && fin.y0 < clear.y1
      expect(overlapsS && overlapsY).toBe(false)
    }
    // The fins over the window run from its top up, and the fins under it from the floor to its sill.
    expect(fins.some((fin) => fin.y0 >= clear.y1 - 1e-9)).toBe(true)
    expect(fins.some((fin) => fin.y1 <= clear.y0 + 1e-9)).toBe(true)
  })

  it('with "over openings" on, louvres run through the window', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'o', 'w', 2, 'windowSmall')
    Object.assign(doc.openings.o, { width: 1.2, height: 1.2, sill: 0.9 })
    withFacade(doc, 'w', 'left', { ...louvreV, overOpenings: true as const })
    const fins = facadeMembers(doc, doc.walls.w, 'left')
    expect(fins.filter((fin) => fin.y0 === 0 && Math.abs(fin.y1 - 3) < 1e-9)).toHaveLength(27)
  })

  it('boards every spacing from the bottom: 0.2 spacing and 0.15 size on a 3 m wall gives 15, the last under the top', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    withFacade(doc, 'w', 'left', { ...louvreV, kind: 'boards', spacing: 0.2, size: 0.15 })
    const boards = facadeMembers(doc, doc.walls.w, 'left')
    expect(boards).toHaveLength(15 * 1)
    const last = boards[boards.length - 1]
    expect(last.y1).toBeLessThanOrEqual(3 + 1e-9)
    expect(last.y0).toBeCloseTo(2.8, 9)
  })

  it('horizontal louvres split left and right of a door', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'door')
    withFacade(doc, 'w', 'left', { ...louvreV, kind: 'louvreH' })
    const bars = facadeMembers(doc, doc.walls.w, 'left').filter((bar) => bar.y0 < 2.1 && bar.y1 > 0.5)
    // A door reaches the floor: the bars low on the wall are split, a piece left and a piece right, never across it.
    const mid = bars.filter((bar) => bar.corners[0].x > 1.5 && bar.corners[1].x < 2.5)
    expect(mid).toHaveLength(0)
    expect(bars.some((bar) => bar.corners[1].x <= 1.5 + 1e-9)).toBe(true)
    expect(bars.some((bar) => bar.corners[0].x >= 2.5 - 1e-9)).toBe(true)
  })

  it('a curved wall keeps every fin at the radius of its own station, out from the face', () => {
    const doc = docWith({ w: [4, 0, 0, 4] })
    doc.walls.w.bulge = 4 * Math.tan(Math.PI / 8)
    expect(arcOf(doc.walls.w)).not.toBeNull()
    withFacade(doc, 'w', 'left', louvreV)
    const fins = facadeMembers(doc, doc.walls.w, 'left').filter((m) => m.kind === 'fin')
    expect(fins.length).toBeGreaterThan(0)
    const arc = arcOf(doc.walls.w)!
    for (const fin of fins) {
      const cx = fin.corners.reduce((sum, p) => sum + p.x, 0) / 4
      const cz = fin.corners.reduce((sum, p) => sum + p.z, 0) / 4
      const r = Math.hypot(cx - arc.center.x, cz - arc.center.z)
      // The fin's centre sits gap + depth/2 beyond the face, which is the face offset from the centre line: radially.
      const out = wallSides(doc.walls.w).left + 0.05 + 0.1 / 2
      expect(Math.abs(Math.abs(r - arc.radius) - out)).toBeLessThan(0.001)
    }
  })

  it('a wall with a base starts its layer at the base', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.base = 0.6
    withFacade(doc, 'w', 'left', louvreV)
    const fin = facadeMembers(doc, doc.walls.w, 'left')[0]
    expect(fin.y0).toBeCloseTo(0.6, 9)
  })

  it('no facade on a side: no members', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    expect(facadeMembers(doc, doc.walls.w, 'left')).toEqual([])
  })
})

describe('facadeRuns and the walker (SPEC v16 rule 15)', () => {
  it('a louvred face with a door: the walker is stopped by two runs, not across the door', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'door')
    withFacade(doc, 'w', 'left', louvreV)
    const runs = facadeRuns(doc, doc.walls.w, louvreV)
    expect(runs).toHaveLength(2)
    const boxes = facadeWalkerBoxes(doc, doc.walls.w, 'left')
    expect(boxes).toHaveLength(2)
    // Each box stands gap + depth = 0.15 m out from the face.
    const face = wallSides(doc.walls.w).left
    const out = Math.abs(leftDistance(doc.walls.w, boxes[0].corners[2]))
    expect(out).toBeCloseTo(face + 0.15, 6)
  })

  it('with "over openings" on, the one run covers the door too', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'door')
    const over: Facade = { ...louvreV, overOpenings: true }
    withFacade(doc, 'w', 'left', over)
    expect(facadeRuns(doc, doc.walls.w, over)).toEqual([[0, 4]])
  })
})

describe('a house with no facades', () => {
  it('gives no members and no walker boxes', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    for (const side of ['left', 'right'] as const) {
      expect(facadeMembers(doc, doc.walls.w, side)).toEqual([])
      expect(facadeWalkerBoxes(doc, doc.walls.w, side)).toEqual([])
    }
  })
})
