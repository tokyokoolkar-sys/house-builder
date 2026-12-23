// R2: a pitched roof is built on the faces of the walls that hold its edges (SPEC R2 rules P1-P8). Every style on
// centred 0.10, 0.15, 0.30 and 0.60 walls and on an offset 0.20 wall, overhang 0: the slopes reach the outer face, the
// undersides sit on the wall tops there, the end pieces are flush with both faces. With every edge at 0.075 nothing moves.
import { Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { levelTop } from '../../core/levels'
import type { Column, HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { dormerFootprints } from './dormers'
import { edgeSupports, type EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { faceOutline } from './outline'
import { faceTop, type SlopeFace } from './pitched'
import { raisedRuns } from './raised'
import { drawnStyle, gableSlopeFaces, GABLE_ENDS, isPitched, pitchedPiecesOf, roofCutPieces, roofGeometry } from './roofGeometry'
import { roofSurfaceAt } from './surface'
import { layRuns, RunLookup } from '../finishes/runs'
import { uprightFaceUVs } from '../finishes/uv'

const at = (x: number, z: number): Vec2 => ({ x, z })
const RECT = [at(0, 0), at(6, 0), at(6, 4), at(0, 4)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]
const ROUND = [at(-3, 0), at(3, 0)]
const TOL = 1e-3

/** A wall under an edge: its thickness and how far its body sits off the line toward the outside. */
interface Support {
  thickness: number
  offset?: number
}

const SUPPORTS: [string, Support][] = [
  ['0.10', { thickness: 0.1 }],
  ['0.15', { thickness: 0.15 }],
  ['0.30', { thickness: 0.3 }],
  ['0.60', { thickness: 0.6 }],
  ['0.20 offset 0.05 out', { thickness: 0.2, offset: 0.05 }],
]
const outerOf = (s: Support) => s.thickness / 2 + (s.offset ?? 0)
const innerOf = (s: Support) => s.thickness / 2 - (s.offset ?? 0)

type Style = RoofShape['style']

function roofOf(style: Style, nodes: Vec2[], bulges: number[], patch: Partial<RoofShape> = {}): RoofShape {
  return {
    id: 'r',
    levelId: 'ground',
    nodes: nodes.map((p) => ({ ...p })),
    bulges,
    style,
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...(style === 'shed' ? { highEdge: 1 } : {}),
    ...(style === 'mansard' ? { breakHeight: 1.5, pitchDegUpper: 20, pitchDeg: 60 } : {}),
    ...patch,
  }
}

/**
 * A house with a wall under every edge of the roof, drawn the roof's way round (so its left is the outside, and a
 * positive offset moves the body out); per edge, or one support for all.
 */
function houseUnder(roof: RoofShape, supports: Support | (Support | null)[]): HouseDoc {
  const doc = emptyDoc()
  roof.nodes.forEach((a, i) => {
    const s = Array.isArray(supports) ? supports[i] : supports
    if (!s) return
    const b = roof.nodes[(i + 1) % roof.nodes.length]
    doc.walls['w' + i] = {
      id: 'w' + i,
      levelId: 'ground',
      a: { ...a },
      b: { ...b },
      bulge: roof.bulges[i] ?? 0,
      thickness: s.thickness,
      ...(s.offset ? { offset: s.offset } : {}),
      finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
    } as Wall
  })
  doc.roofs.r = roof
  return doc
}

/** Edge i's ends, its unit direction and its unit normal out of the outline. */
function edgeFrame(nodes: readonly Vec2[], i: number) {
  const a = nodes[i]
  const b = nodes[(i + 1) % nodes.length]
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }
  let twice = 0
  nodes.forEach((p, k) => (twice += p.x * nodes[(k + 1) % nodes.length].z - nodes[(k + 1) % nodes.length].x * p.z))
  // Left of a→b is (dir.z, -dir.x); that is out of the outline when the ring runs this way round.
  const way = twice > 0 ? 1 : -1
  const out = { x: way * dir.z, z: -way * dir.x }
  const outBy = (p: Vec2) => (p.x - a.x) * out.x + (p.z - a.z) * out.z
  const along = (p: Vec2) => (p.x - a.x) * dir.x + (p.z - a.z) * dir.z
  const point = (s: number, o: number): Vec2 => ({ x: a.x + dir.x * s + out.x * o, z: a.z + dir.z * s + out.z * o })
  return { a, b, len, dir, out, outBy, along, point }
}

const slopesOf = (roof: RoofShape, top: number, faces: readonly EdgeFace[]): SlopeFace[] =>
  drawnStyle(roof) === 'gable' ? gableSlopeFaces(roof, top, faces) : (pitchedPiecesOf(roof, top, faces)?.faces ?? [])

const STYLES: [string, Style, Vec2[]][] = [
  ['gable', 'gable', RECT],
  ['shed', 'shed', RECT],
  ['butterfly', 'butterfly', RECT],
  ['hip (rectangle)', 'hip', RECT],
  ['hip (L)', 'hip', L],
  ['mansard', 'mansard', RECT],
]

/** The edges whose underside sits on the wall top at the outer face (T1 b). */
function eavesOf(style: Style, roof: RoofShape): number[] {
  if (style === 'gable') return [0, 2]
  if (style === 'shed') return [((roof.highEdge ?? 0) + 2) % 4]
  if (style === 'hip' || style === 'mansard') return roof.nodes.map((_, i) => i)
  return []
}

// A notch narrower than the moves first: warnOnce speaks once per run, so nothing before it may have warned.
describe('a face outline that cannot carry the roof (P8)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('falls back to today\'s roof, with a warning, on a notch narrower than the moves', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const notched = [at(0, 0), at(6, 0), at(6, 4), at(3.1, 4), at(3.1, 2), at(2.9, 2), at(2.9, 4), at(0, 4)]
    for (const style of ['hip', 'mansard'] as const) {
      const roof = roofOf(style, notched, notched.map(() => 0))
      const doc = houseUnder(roof, { thickness: 0.6 })
      const faces = pitchedEdgeFaces(doc, roof)
      // The notch's floor (edge 4) is shorter than its wall is thick, so nothing holds it; every other edge moves 0.225.
      faces.forEach((f, i) => expect(f.outer).toBeCloseTo(i === 4 ? 0.075 : 0.3, 9))
      const top = levelTop(doc, 'ground')
      expect(pitchedPiecesOf(roof, top)).not.toBeNull()
      expect(JSON.parse(JSON.stringify(pitchedPiecesOf(roof, top, faces)))).toEqual(JSON.parse(JSON.stringify(pitchedPiecesOf(roof, top))))
      const today = Array.from(roofGeometry(roof, top).getAttribute('position').array)
      expect(Array.from(roofGeometry(roof, top, false, undefined, undefined, [], faces).getAttribute('position').array)).toEqual(today)
      expect(() => roofSurfaceAt(doc, roof, at(1, 1))).not.toThrow()
    }
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("could not be built on its walls' faces"), undefined)
  })
})

describe('pitchedEdgeFaces (P2)', () => {
  const square = roofOf('hip', RECT, [0, 0, 0, 0])

  it('gives each held edge its wall\'s outer and inner face, the largest outer when walls overlap', () => {
    const doc = houseUnder(square, [{ thickness: 0.3 }, { thickness: 0.6 }, { thickness: 0.2, offset: 0.05 }, null])
    doc.walls.extra = { ...doc.walls.w0, id: 'extra', thickness: 0.4, a: at(1, 0), b: at(4, 0) }
    const faces = pitchedEdgeFaces(doc, square)
    expect(faces[0].outer).toBeCloseTo(0.2, 9)
    expect(faces[0].inner).toBeCloseTo(0.2, 9)
    expect(faces[1]).toEqual({ outer: 0.3, inner: 0.3 })
    expect(faces[2].outer).toBeCloseTo(0.15, 9)
    expect(faces[2].inner).toBeCloseTo(0.05, 9)
    // No wall: 0.075 both ways.
    expect(faces[3]).toEqual({ outer: 0.075, inner: 0.075 })
  })

  it('keeps 0.075 on an edge held only by columns', () => {
    const doc = houseUnder(square, [null, null, null, null])
    doc.columns.c = { id: 'c', levelId: 'ground', at: at(3, 0), section: 'square', width: 0.6, height: 3 } as Column
    expect(pitchedEdgeFaces(doc, square)[0]).toEqual({ outer: 0.075, inner: 0.075 })
    // edgeSupports (the flat rule) does take the column: the pitched resolver is its own.
    expect(edgeSupports(doc, square)[0]).toBeCloseTo(0.3, 9)
  })

  it('takes a held wall shorter than its edge but longer than its own thickness', () => {
    const doc = houseUnder(square, [null, null, null, null])
    doc.walls.w = { id: 'w', levelId: 'ground', a: at(2, 0), b: at(3, 0), bulge: 0, thickness: 0.3 } as Wall
    expect(pitchedEdgeFaces(doc, square)[0].outer).toBeCloseTo(0.15, 9)
  })

  it('keeps 0.075 under a wall exactly its own thickness long, or shorter', () => {
    for (const length of [0.5, 0.3]) {
      const doc = houseUnder(square, [null, null, null, null])
      doc.walls.w = { id: 'w', levelId: 'ground', a: at(2, 0), b: at(2 + length, 0), bulge: 0, thickness: 0.5 } as Wall
      expect(pitchedEdgeFaces(doc, square)[0]).toEqual({ outer: 0.075, inner: 0.075 })
    }
  })

  it('keeps 0.075 on a held edge with a wall of the level above standing on it, and since v49 stops it at that wall', () => {
    const doc = houseUnder(square, { thickness: 0.3 })
    doc.levels.push({ id: 'up', height: 3 } as HouseDoc['levels'][number])
    doc.walls.up = { id: 'up', levelId: 'up', a: at(0, 0), b: at(6, 0), bulge: 0, thickness: 0.3 } as Wall
    const faces = pitchedEdgeFaces(doc, square)
    expect({ ...faces[0], stop: undefined, walls: undefined }).toEqual({ outer: 0.075, inner: 0.075, stop: undefined, walls: undefined })
    // v49 (round 2 Q5): at the upstairs wall's face toward the roof, half its 0.3 in from the edge's line; the wall as
    // built (alone on its level, no join) its footprint only.
    expect(faces[0].stop).toBeCloseTo(-0.15, 9)
    expect(faces[0].walls).toHaveLength(1)
    expect(faces[1].outer).toBeCloseTo(0.15, 9)
  })
})

describe('faceOutline (P1, P4)', () => {
  it('is the very same array when no edge moves', () => {
    const faces = RECT.map(() => ({ outer: 0.075, inner: 0.075 }))
    expect(faceOutline(RECT, faces)).toBe(RECT)
    expect(faceOutline(RECT)).toBe(RECT)
    expect(faceOutline(RECT, RECT.map(() => ({ outer: 0.075 + 1e-12, inner: 0.2 })))).toBe(RECT)
  })

  it('moves each line out by outer - 0.075, corners where the lines cross', () => {
    const faces = [0.3, 0.15, 0.15, 0.15].map((t) => ({ outer: t / 2, inner: t / 2 }))
    const o = faceOutline(RECT, faces)
    expect(o[0].x).toBeCloseTo(0, 12)
    expect(o[0].z).toBeCloseTo(-0.075, 12)
    expect(o[1].x).toBeCloseTo(6, 12)
    expect(o[1].z).toBeCloseTo(-0.075, 12)
    expect(o[2]).toEqual(RECT[2])
  })

  it('gives both edges the larger move where they turn by less than 45 degrees', () => {
    const bent = [at(0, 0), at(6, 0), at(6, 4), at(3, 4.131), at(0, 4)]
    const faces = [0.15, 0.15, 0.3, 0.15, 0.15].map((t) => ({ outer: t / 2, inner: t / 2 }))
    const o = faceOutline(bent, faces)
    // The shallow corner is pushed straight out, not 0.86 m along its bisector.
    expect(Math.hypot(o[3].x - 3, o[3].z - 4.131)).toBeLessThan(0.1)
  })
})

describe.each(SUPPORTS)('pitched roofs on %s walls, overhang 0 (T1)', (_, support) => {
  const outer = outerOf(support)
  const inner = innerOf(support)

  it.each(STYLES)('a. %s: the slopes reach the outer face past every held edge', (_, style, nodes) => {
    const roof = roofOf(style, nodes, nodes.map(() => 0))
    const doc = houseUnder(roof, support)
    const top = levelTop(doc, 'ground')
    const faces = pitchedEdgeFaces(doc, roof)
    faces.forEach((f) => expect(f.outer).toBeCloseTo(outer, 9))
    const corners = slopesOf(roof, top, faces).flatMap((f) => f.polygon)
    nodes.forEach((_, i) => {
      const e = edgeFrame(nodes, i)
      const near = corners.filter((p) => Math.abs(e.outBy(p)) < 1 && e.along(p) > -1 && e.along(p) < e.len + 1)
      expect(Math.max(...near.map(e.outBy))).toBeCloseTo(outer, 3)
    })
  })

  it.each(STYLES.filter(([, s]) => s !== 'butterfly'))('b. %s: the underside sits on the wall top at the outer face, never below it', (_, style, nodes) => {
    const roof = roofOf(style, nodes, nodes.map(() => 0))
    const doc = houseUnder(roof, support)
    const top = levelTop(doc, 'ground')
    // A gable's slab is cut square to the slope at its eave, so over the wall face a plumb line meets that cut, not the
    // underside: read the underside off its plane faces. The others' slabs have upright sides: read roofSurfaceAt.
    const planes = slopesOf(roof, top, pitchedEdgeFaces(doc, roof))
    const underAt = (p: Vec2) => {
      if (style !== 'gable') return roofSurfaceAt(doc, roof, p)?.under ?? null
      const on = planes.filter((f) => pointInPolygon(p, f.polygon))
      return on.length ? Math.min(...on.map((f) => faceTop(f, p) - f.drop)) : null
    }
    for (const i of eavesOf(style, roof)) {
      const e = edgeFrame(nodes, i)
      for (const t of [0.25, 0.5, 0.75]) {
        const under = underAt(e.point(t * e.len, outer - 1e-4))
        expect(under).not.toBeNull()
        expect(Math.abs(under! - top)).toBeLessThan(TOL)
        for (let k = 0; k <= 8; k++) {
          const o = -inner + 1e-4 + ((outer + inner - 2e-4) * k) / 8
          const s = underAt(e.point(t * e.len, o))
          expect(s).not.toBeNull()
          expect(s!).toBeGreaterThanOrEqual(top - 1e-9)
        }
      }
    }
  })

  it.each(STYLES.filter(([, s]) => s === 'gable' || s === 'shed' || s === 'butterfly'))('c. %s: the end pieces are flush with both faces of the wall', (_, style, nodes) => {
    const roof = roofOf(style, nodes, nodes.map(() => 0))
    const doc = houseUnder(roof, support)
    const top = levelTop(doc, 'ground')
    const faces = pitchedEdgeFaces(doc, roof)
    const drawn = roofGeometry(roof, top, false, undefined, undefined, [], faces)
    const ends = roofCutPieces(roof, drawn, top, undefined, [], faces).filter((p) => p.faceGroup === GABLE_ENDS)
    const expected = style === 'gable' ? 2 : style === 'shed' ? 3 : 4
    expect(ends.length).toBeGreaterThanOrEqual(expected)
    const seen = new Set<number>()
    for (const piece of ends) {
      const array = piece.solid.getAttribute('position').array
      const points: Vec2[] = []
      for (let k = 0; k < array.length; k += 3) points.push(at(array[k], array[k + 2]))
      const i = nodes.findIndex((_, j) => points.every((p) => Math.abs(edgeFrame(nodes, j).outBy(p)) < 0.7))
      expect(i).toBeGreaterThanOrEqual(0)
      seen.add(i)
      const e = edgeFrame(nodes, i)
      expect(Math.max(...points.map(e.outBy))).toBeCloseTo(outer, 3)
      expect(Math.min(...points.map(e.outBy))).toBeCloseTo(-inner, 3)
    }
    expect(seen.size).toBe(expected)
  })

  it('c2. a gable’s end pieces, as a cut draws them, take u from the runs as the roof drawn whole does (SPEC v43 J2)', () => {
    const roof = roofOf('gable', RECT, RECT.map(() => 0))
    const doc = houseUnder(roof, support)
    const top = levelTop(doc, 'ground')
    const faces = pitchedEdgeFaces(doc, roof)
    // The walls' outer faces round the box, as runs whose u is 0.37 m on from where it would lie alone.
    const ring = [at(-outer, -outer), at(6 + outer, -outer), at(6 + outer, 4 + outer), at(-outer, 4 + outer)]
    const laid = layRuns(ring.map((a, i) => ({ a, b: ring[(i + 1) % 4], facing: at(ring[(i + 1) % 4].z - a.z, a.x - ring[(i + 1) % 4].x) })))
    for (const face of laid) face.c += 0.37
    const runs = [new RunLookup(laid)]
    const whole = uprightFaceUVs(roofGeometry(roof, top, false, undefined, undefined, [], faces), GABLE_ENDS, { runs })
    const ends = roofCutPieces(roof, whole, top, undefined, [], faces, { runs }).filter((p) => p.faceGroup === GABLE_ENDS)
    expect(ends.length).toBeGreaterThanOrEqual(2)
    const checked = new Map<unknown, number>()
    for (const geometry of [whole, ...ends.map((p) => p.solid)]) {
      const position = geometry.getAttribute('position')
      const uv = geometry.getAttribute('uv')
      const index = geometry.getIndex()
      for (const group of geometry.groups.filter((g) => g.materialIndex === GABLE_ENDS))
        for (let k = group.start; k + 2 < group.start + group.count; k += 3) {
          const corners = [k, k + 1, k + 2].map((j) => (index ? index.getX(j) : j))
          const p = corners.map((i) => new Vector3().fromBufferAttribute(position, i))
          const normal = new Vector3().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0]))
          if (Math.hypot(normal.x, normal.z) < 0.99 * normal.length()) continue
          // A triangle in a wall's outer face, facing its way, takes that face's u.
          const face = laid.find((f) => f.n.x * normal.x + f.n.z * normal.z > 0 && p.every((q) => Math.abs(f.n.x * (q.x - f.a.x) + f.n.z * (q.z - f.a.z)) < 1e-6))
          if (!face) continue
          corners.forEach((i, j) => expect(uv.getX(i)).toBeCloseTo(face.c + p[j].x * face.d.x + p[j].z * face.d.z, 4))
          checked.set(geometry, (checked.get(geometry) ?? 0) + 1)
        }
    }
    // Both ends' outer faces, in the roof drawn whole and in the cut's pieces.
    expect(checked.get(whole)).toBeGreaterThanOrEqual(2)
    expect([...checked].filter(([geometry]) => geometry !== whole).length).toBeGreaterThanOrEqual(2)
  })

  it('d. a hip\'s corner eave is at the crossing of the two wall faces', () => {
    const roof = roofOf('hip', RECT, [0, 0, 0, 0])
    const doc = houseUnder(roof, support)
    const corners = pitchedPiecesOf(roof, levelTop(doc, 'ground'), pitchedEdgeFaces(doc, roof))!.faces.flatMap((f) => f.polygon)
    expect(corners.some((p) => Math.hypot(p.x + outer, p.z + outer) < 1e-9)).toBe(true)
  })

  it('g. a cone\'s rim is the ring\'s outer face', () => {
    const roof = roofOf('cone', ROUND, [3, 3])
    const doc = houseUnder(roof, support)
    const top = levelTop(doc, 'ground')
    const array = roofGeometry(roof, top, false, undefined, undefined, [], pitchedEdgeFaces(doc, roof)).getAttribute('position').array
    let rim = 0
    for (let k = 0; k < array.length; k += 3) rim = Math.max(rim, Math.hypot(array[k], array[k + 2]))
    expect(rim).toBeCloseTo(3 + outer, 3)
    expect(roofSurfaceAt(doc, roof, at(3 + outer - 1e-4, 0))).not.toBeNull()
    expect(roofSurfaceAt(doc, roof, at(3 + outer + 1e-3, 0))).toBeNull()
  })
})

describe('the d. and c. numbers the design names', () => {
  it('d. 0.30 gives the hip corner (0.15, 0.15) out, 0.60 gives (0.3, 0.3)', () => {
    for (const [t, d] of [[0.3, 0.15], [0.6, 0.3]]) {
      const roof = roofOf('hip', RECT, [0, 0, 0, 0])
      const doc = houseUnder(roof, { thickness: t })
      const corners = pitchedPiecesOf(roof, levelTop(doc, 'ground'), pitchedEdgeFaces(doc, roof))!.faces.flatMap((f) => f.polygon)
      expect(corners.some((p) => Math.hypot(p.x + d, p.z + d) < 1e-9)).toBe(true)
    }
  })
})

function segmentGap(p: Vec2, a: Vec2, b: Vec2): number {
  const d = { x: b.x - a.x, z: b.z - a.z }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / (d.x * d.x + d.z * d.z)))
  return Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t)
}

/** The worst step between two faces at any corner of one on the other's outline (as hipSeams.test), and how many. */
function worstStep(faces: readonly SlopeFace[]): { step: number; seen: number } {
  let step = 0
  let seen = 0
  for (const f of faces)
    for (const g of faces) {
      if (f === g || (f.plane !== undefined && f.plane === g.plane)) continue
      for (const p of f.polygon) {
        if (!g.polygon.some((a, i) => segmentGap(p, a, g.polygon[(i + 1) % g.polygon.length]) < 1e-6)) continue
        seen++
        step = Math.max(step, Math.abs(faceTop(f, p) - faceTop(g, p)))
      }
    }
  return { step, seen }
}

describe('mixed supports (T1 e)', () => {
  it('a 0.30 / 0.15 gable keeps its pitch and moves the ridge 0.0375 toward the thick wall, 0.0375 tan higher', () => {
    const roof = roofOf('gable', RECT, [0, 0, 0, 0])
    const mixed = houseUnder(roof, [{ thickness: 0.3 }, { thickness: 0.15 }, { thickness: 0.15 }, { thickness: 0.15 }])
    const even = houseUnder(roof, { thickness: 0.15 })
    const top = levelTop(mixed, 'ground')
    const [a] = gableSlopeFaces(roof, top, pitchedEdgeFaces(mixed, roof))
    const [a0] = gableSlopeFaces(roof, top, pitchedEdgeFaces(even, roof))
    const ridge = Math.max(...a.polygon.map((p) => p.z))
    const ridge0 = Math.max(...a0.polygon.map((p) => p.z))
    expect(ridge0).toBeCloseTo(2, 9)
    expect(ridge).toBeCloseTo(2 - 0.0375, 9)
    const tan = Math.tan((35 * Math.PI) / 180)
    expect(faceTop(a, at(3, ridge)) - faceTop(a0, at(3, ridge0))).toBeCloseTo(0.0375 * tan, 9)
    expect(Math.hypot(a.g.x, a.g.z)).toBeCloseTo(tan, 12)
    // Both eaves' undersides on their wall tops, at their own outer faces.
    const [, b] = gableSlopeFaces(roof, top, pitchedEdgeFaces(mixed, roof))
    expect(faceTop(a, at(3, -0.15)) - a.drop).toBeCloseTo(top, 9)
    expect(faceTop(b, at(3, 4.075)) - b.drop).toBeCloseTo(top, 9)
  })

  it.each([
    ['a mixed hip (L)', 'hip', L, [0.3, 0.15, 0.15, 0.6, 0.15, 0.15]],
    ['a mixed mansard', 'mansard', RECT, [0.3, 0.15, 0.6, 0.1]],
    ['a hip with a 5 degree corner', 'hip', [at(0, 0), at(6, 0), at(6, 4), at(3, 4.131), at(0, 4)], [0.15, 0.15, 0.3, 0.15, 0.6]],
  ] as [string, Style, Vec2[], number[]][])('%s has no step at its seams', (_, style, nodes, thick) => {
    const roof = roofOf(style, nodes, nodes.map(() => 0))
    const doc = houseUnder(roof, thick.map((thickness) => ({ thickness })))
    const faces = pitchedEdgeFaces(doc, roof)
    expect(faceOutline(roof.nodes, faces)).not.toBe(roof.nodes)
    const pieces = pitchedPiecesOf(roof, levelTop(doc, 'ground'), faces)!
    const { step, seen } = worstStep(pieces.faces)
    expect(seen).toBeGreaterThan(nodes.length * 2)
    expect(step).toBeLessThan(1e-9)
  })
})

/** The T0 roofs' outlines on 0.15 walls: thickness unset, set to 0.15, and no walls. */
const T0: [string, Style, Vec2[], number[]][] = [
  ['gable', 'gable', RECT, [0, 0, 0, 0]],
  ['shed', 'shed', RECT, [0, 0, 0, 0]],
  ['butterfly', 'butterfly', RECT, [0, 0, 0, 0]],
  ['hip', 'hip', L, [0, 0, 0, 0, 0, 0]],
  ['mansard', 'mansard', [at(0, 0), at(10, 0), at(10, 8), at(0, 8)], [0, 0, 0, 0]],
  ['cone', 'cone', ROUND, [3, 3]],
]

describe('byte identity with every edge at 0.075', () => {
  const same = (doc: HouseDoc, roof: RoofShape) => {
    const faces = pitchedEdgeFaces(doc, roof)
    expect(faceOutline(roof.nodes, faces)).toBe(roof.nodes)
    const top = levelTop(doc, roof.levelId)
    const raised = raisedRuns(doc, roof)
    const holes = dormerFootprints(roof)
    const supports = edgeSupports(doc, roof)
    const today = roofGeometry(roof, top, false, supports, raised, holes)
    const now = roofGeometry(roof, top, false, supports, raised, holes, faces)
    expect(Array.from(now.getAttribute('position').array)).toEqual(Array.from(today.getAttribute('position').array))
    const cut = (f?: readonly EdgeFace[]) => roofCutPieces(roof, today, top, raised, holes, f).map((p) => Array.from(p.solid.getAttribute('position').array))
    expect(cut(faces)).toEqual(cut())
  }

  it('holds for every pitched roof of every reference house but the one stopped at a taller wall (v49)', () => {
    let roofs = 0
    const stopped: string[] = []
    for (const [name, doc] of Object.entries(referenceHouses()))
      for (const roof of Object.values(doc.roofs)) {
        if (!isPitched(roof.style)) continue
        // v49 (round 2 Q5): v15's shed runs along a wall of the level above, and stops at its face (lowerRoofs.test).
        if (pitchedEdgeFaces(doc, roof).some((face) => face.stop !== undefined)) {
          stopped.push(`${name} ${roof.style}`)
          continue
        }
        same(doc, roof)
        roofs++
      }
    expect(roofs).toBeGreaterThan(0)
    expect(stopped).toEqual(['v15 shed'])
  })

  it.each(T0)('holds for the T0 %s on unset, 0.15 and no walls', (_, style, nodes, bulges) => {
    for (const variant of ['unset', 'set', 'none'] as const) {
      const roof = roofOf(style, nodes, bulges, { overhangs: nodes.map(() => 0.3) })
      const doc = houseUnder(roof, variant === 'none' ? nodes.map(() => null) : { thickness: 0.15 })
      if (variant === 'unset') for (const w of Object.values(doc.walls)) delete w.thickness
      same(doc, roof)
    }
  })
})
