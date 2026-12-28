import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { markerLines } from './markerLines'
import { metresPerPixel, pickSnap, resolveSnap, snapTargets } from './objectSnap'

const p = (x: number, z: number): Vec2 => ({ x, z })
const house = () => docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 3] })

describe('snap targets (SPEC v11 Q4)', () => {
  it('lists wall ends, midpoints, both faces, the line and the guide of each straight wall', () => {
    const marks = snapTargets(docWith({ n: [0, 0, 4, 0] }), 'ground').map((t) => t.mark)
    expect(marks.sort()).toEqual(['end', 'end', 'face', 'face', 'guide', 'line', 'mid'])
  })

  it('adds the corners of floors, roofs and voids on the level, and leaves out what is excluded', () => {
    const doc = house()
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [p(5, 5), p(6, 5), p(6, 6)], finish: { kind: 'wood', color: 'oak' } as never, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }
    const all = snapTargets(doc, 'ground')
    // v56 (SPEC v56 rule 7): and the two corners of the walls' faces.
    expect(all.filter((t) => t.mark === 'corner' && t.owner === 'f')).toHaveLength(3)
    expect(all.filter((t) => t.mark === 'corner' && t.owner !== 'f')).toHaveLength(2)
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

describe('profiles (advisor review, 2026-12-10)', () => {
  it("'walls' has no faces and no corners, and its guides run the whole wall line", () => {
    const doc = house()
    doc.floors.f = { id: 'f', levelId: 'ground', nodes: [p(5, 5), p(6, 5), p(6, 6)], finish: { kind: 'wood', color: 'oak' } as never, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }
    const targets = snapTargets(doc, 'ground', { profile: 'walls' })
    expect(targets.some((t) => t.mark === 'face' || t.mark === 'corner')).toBe(false)
    // Along the span, the line itself catches: a wall drawn there joins on it (v42 S1: marked as the wall's line).
    expect(pickSnap(p(2.5, 0.04), targets, 0.05)).toEqual({ at: p(2.5, 0), mark: 'line', line: [p(0, 0), p(4, 0)], free: true })
    expect(pickSnap(p(6, 0.04), targets, 0.05)?.mark).toBe('guide')
  })

  it("'shapes' catches the wall's line along it (v42 S1), the face only where the line is out of reach, the guide past its ends", () => {
    const targets = snapTargets(house(), 'ground')
    expect(pickSnap(p(2.5, 0.01), targets, 0.08)).toEqual({ at: p(2.5, 0), mark: 'line', line: [p(0, 0), p(4, 0)], free: true })
    // v42 S2: the face is nearer, but the line is in reach too, so the line wins.
    expect(pickSnap(p(2.5, 0.06), targets, 0.08)?.mark).toBe('line')
    expect(pickSnap(p(2.5, 0.1), targets, 0.05)?.mark).toBe('face')
    expect(pickSnap(p(-1, 0.01), targets, 0.05)?.mark).toBe('guide')
  })
})

describe('resolveSnap', () => {
  const grid = (q: Vec2) => ({ x: Math.round(q.x * 2) / 2, z: Math.round(q.z * 2) / 2 })
  const targets = snapTargets(house(), 'ground')

  it('a point catch is exact', () => {
    expect(resolveSnap(p(4.03, 0.02), targets, 0.1, grid, true).at).toEqual(p(4, 0))
  })

  it('a line catch takes the grid along the line', () => {
    const { at, hit } = resolveSnap(p(2.37, 0.1), targets, 0.05, grid, true)
    expect(at).toEqual(p(2.5, 0.075))
    expect(hit?.at).toEqual(at)
  })

  it('not allowed (Ctrl, switch off), or nothing in reach: the grid', () => {
    expect(resolveSnap(p(4.03, 0.02), targets, 0.1, grid, false)).toEqual({ at: p(4, 0), hit: null })
    expect(resolveSnap(p(9.2, 9.3), targets, 0.1, grid, true)).toEqual({ at: p(9, 9.5), hit: null })
  })
})

// v42 phase 2 (SPEC v42 rules S1-S6): points catch the walls' lines and the parts' edges, on this level and the one below.
const floorAt = (id: string, levelId: string, nodes: Vec2[], bulges?: number[]) =>
  ({ id, levelId, nodes, ...(bulges ? { bulges } : {}), finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }) as never

describe('v42 S1: a wall’s line catches along its whole length', () => {
  it('on a curved wall, at the nearest point of the arc, keeping the curve', () => {
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 1
    // The arc bows to the chord's left (z < 0 for a→b along +x), peaking at (2, -1), its midpoint; this is off it.
    const hit = pickSnap(p(0.77, -0.69), snapTargets(doc, 'ground'), 0.06)
    expect(hit?.mark).toBe('line')
    expect(hit?.curve).toEqual({ a: p(0, 0), b: p(4, 0), bulge: 1 })
    // On the circle through the arc: centre (2, 1.5), radius 2.5.
    expect(Math.hypot(hit!.at.x - 2, hit!.at.z - 1.5)).toBeCloseTo(2.5, 9)
    expect(hit?.free).toBe(true)
  })

  it('slides along the arc to the grid, staying on it', () => {
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 1
    const grid = (q: Vec2) => ({ x: Math.round(q.x), z: Math.round(q.z) })
    const { at } = resolveSnap(p(1.1, -0.85), snapTargets(doc, 'ground'), 0.06, grid, true)
    expect(Math.hypot(at.x - 2, at.z - 1.5)).toBeCloseTo(2.5, 9)
    // The grid point (1, -1) taken onto the arc.
    expect(at.x).toBeCloseTo(2 + (-1 * 2.5) / Math.hypot(-1, -2.5), 6)
  })

  it('where two walls’ lines cross, the crossing wins and shows both lines', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [3, -2, 3, 3] })
    const hit = pickSnap(p(3.03, 0.02), snapTargets(doc, 'ground'), 0.06)
    expect(hit?.at).toEqual(p(3, 0))
    expect([hit?.line, hit?.cross]).toEqual(expect.arrayContaining([[p(0, 0), p(4, 0)], [p(3, -2), p(3, 3)]]))
  })
})

describe('v42 phase 2 review fixes', () => {
  it('where two curved walls cross, the crossing wins, on both arcs (reviewer)', () => {
    const doc = docWith({ a: [0, 0, 4, 0], b: [0, -0.8, 4, -0.8] })
    doc.walls.a.bulge = 1
    doc.walls.b.bulge = -1
    const hit = pickSnap(p(0.39, -0.38), snapTargets(doc, 'ground'), 0.1)
    // Centres (2, 1.5) and (2, -2.3), both radius 2.5: they meet at z = -0.4, x = 2 - sqrt(2.5² - 1.9²).
    expect(hit?.at.x).toBeCloseTo(2 - Math.sqrt(2.64), 9)
    expect(hit?.at.z).toBeCloseTo(-0.4, 9)
    expect(hit?.curve && hit?.crossCurve).toBeTruthy()
    expect(hit?.free).toBeUndefined()
  })

  it('a catch on a wall’s line keeps the point on the wall, not past its end (reviewer)', () => {
    const doc = docWith({ w: [0, 0.3, 0.8, 0.3] })
    const grid = (q: Vec2) => ({ x: Math.round(q.x * 2) / 2, z: Math.round(q.z * 2) / 2 })
    const { at, hit } = resolveSnap(p(0.76, 0.31), snapTargets(doc, 'ground'), 0.03, grid, true)
    expect(hit?.mark).toBe('line')
    expect(at).toEqual(p(0.8, 0.3))
  })

  it('a guide still runs on past the wall’s end', () => {
    const doc = docWith({ w: [0, 0, 1, 0] })
    const grid = (q: Vec2) => ({ x: Math.round(q.x), z: Math.round(q.z) })
    const { at, hit } = resolveSnap(p(2.6, 0.02), snapTargets(doc, 'ground'), 0.05, grid, true)
    expect(hit?.mark).toBe('guide')
    expect(at).toEqual(p(3, 0))
  })

  it('a bulge too small to bend a wall leaves it straight, with its line and guide (reviewer)', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.bulge = 1e-12
    const marks = new Set(snapTargets(doc, 'ground').map((t) => t.kind + ':' + t.mark))
    // Faces stay off: the app gives a wall with any bulge none (straightFaces).
    expect([...marks].sort()).toEqual(['line:guide', 'line:line', 'point:end', 'point:mid'])
  })

  it('a catch at an arc’s end is clean of float noise', () => {
    const doc = docWith({ c: [0, 0, 4, 0] })
    doc.walls.c.bulge = 1
    const grid = (q: Vec2) => ({ x: Math.round(q.x), z: Math.round(q.z) })
    // Past the arc's end the nearest point of the arc is its end (4, 0).
    const { at } = resolveSnap(p(4.04, -0.3), snapTargets(doc, 'ground'), 0.32, grid, true)
    expect(at).toEqual(p(4, 0))
    expect(Object.is(at.z, -0)).toBe(false)
  })
})

describe('v42 S3: upstairs, the walls of the level below catch too', () => {
  const doc = () => {
    const d = docWith({ n: [0, 0, 4, 0] })
    d.levels.push({ id: 'up', height: 3 })
    return d
  }

  it('their ends, midpoints and lines, for shapes and for walls', () => {
    expect(pickSnap(p(4.02, 0.01), snapTargets(doc(), 'up'), 0.06)).toEqual({ at: p(4, 0), mark: 'end' })
    expect(pickSnap(p(1, 0.03), snapTargets(doc(), 'up'), 0.06)?.mark).toBe('line')
    expect(pickSnap(p(1, 0.03), snapTargets(doc(), 'up', { profile: 'walls' }), 0.06)?.mark).toBe('line')
  })

  it('but not the walls of a level further down', () => {
    const d = doc()
    d.levels.push({ id: 'top', height: 3 })
    expect(snapTargets(d, 'top')).toEqual([])
  })
})

describe('v42 S4: the parts’ edges catch along them', () => {
  it('a floor’s edge, onto the edge; its corner wins near the corner', () => {
    const doc = docWith({})
    doc.floors.f = floorAt('f', 'ground', [p(5, 5), p(7, 5), p(7, 6)])
    const targets = snapTargets(doc, 'ground')
    expect(pickSnap(p(6, 5.03), targets, 0.05)).toEqual({ at: p(6, 5), mark: 'edge', line: [p(5, 5), p(7, 5)], free: true })
    expect(pickSnap(p(5.03, 5.02), targets, 0.05)?.mark).toBe('corner')
    expect(snapTargets(doc, 'ground', { exclude: new Set(['f']) })).toEqual([])
  })

  it('a railing’s edges and points', () => {
    const doc = docWith({})
    doc.railings.r = { id: 'r', levelId: 'ground', nodes: [p(0, 8), p(3, 8)], kind: 'solid', height: 1, finish: { kind: 'painted', color: '#ffffff' } } as never
    const targets = snapTargets(doc, 'ground')
    expect(pickSnap(p(1, 8.02), targets, 0.05)?.mark).toBe('edge')
    expect(pickSnap(p(3.01, 8.01), targets, 0.05)?.mark).toBe('corner')
  })

  it('a curved edge along its arc', () => {
    const doc = docWith({})
    doc.floors.f = floorAt('f', 'ground', [p(0, 0), p(4, 0), p(4, 3), p(0, 3)], [1, 0, 0, 0])
    // Off the curve's middle (2, -1), which is a point of its own.
    const hit = pickSnap(p(0.77, -0.69), snapTargets(doc, 'ground'), 0.05)
    expect(hit?.mark).toBe('edge')
    expect(hit?.curve).toEqual({ a: p(0, 0), b: p(4, 0), bulge: 1 })
  })

  it('a wall’s line beats a part’s edge lying on it', () => {
    const doc = docWith({ n: [0, 0, 4, 0] })
    doc.floors.f = floorAt('f', 'ground', [p(0, 0), p(4, 0), p(4, -2), p(0, -2)])
    expect(pickSnap(p(1.3, 0.01), snapTargets(doc, 'ground'), 0.05)?.mark).toBe('line')
  })

  it('walls drawing (the walls profile) has no part edges', () => {
    const doc = docWith({})
    doc.floors.f = floorAt('f', 'ground', [p(5, 5), p(7, 5), p(7, 6)])
    expect(snapTargets(doc, 'ground', { profile: 'walls' })).toEqual([])
  })
})

describe('v42 S5: the marker says what caught', () => {
  const size = 0.1
  it('the wall’s whole line, solid; a face, a short bar; an edge, a short dashed bar; a guide, dashed', () => {
    const line: [Vec2, Vec2] = [p(0, 0), p(4, 0)]
    expect(markerLines({ at: p(1, 0), mark: 'line', line }, size)).toEqual([{ points: [p(0, 0), p(4, 0)], dashed: false }])
    expect(markerLines({ at: p(1, 0.075), mark: 'face', line }, size)).toEqual([{ points: [p(0.7, 0.075), p(1.3, 0.075)], dashed: false }])
    expect(markerLines({ at: p(1, 0), mark: 'edge', line }, size)).toEqual([{ points: [p(0.7, 0), p(1.3, 0)], dashed: true }])
    expect(markerLines({ at: p(6, 0), mark: 'guide', line }, size)[0].dashed).toBe(true)
    expect(markerLines({ at: p(4, 0), mark: 'end' }, size)).toEqual([])
  })

  it('a crossing draws both lines; a curved wall’s line follows its arc', () => {
    const crossing = markerLines({ at: p(3, 0), mark: 'line', line: [p(0, 0), p(4, 0)], cross: [p(3, -2), p(3, 2)] }, size)
    expect(crossing).toHaveLength(2)
    const arc = markerLines({ at: p(2, -1), mark: 'line', curve: { a: p(0, 0), b: p(4, 0), bulge: 1 } }, size)
    expect(arc).toHaveLength(1)
    expect(arc[0].points.length).toBeGreaterThan(8)
    for (const q of arc[0].points) expect(Math.hypot(q.x - 2, q.z - 1.5)).toBeCloseTo(2.5, 6)
  })
})
