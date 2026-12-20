// v16: the hole of an arched or round opening follows its shape (SPEC v16 rule 6).
import { describe, expect, it } from 'vitest'
import { PLAN_CUT_HEIGHT } from '../../core/constants'
import { shapeOutline } from '../../core/openingShape'
import type { HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { arcLength, closestAlong, pointAt } from './arc'
import { wallPrisms, type Prism } from './footprint'
import { wallBands } from './joins'
import { bandSplits, boxesFor, wallBoxes, type WallBox } from './wallShape'

const straight: Wall = {
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
}
/** a 6 m chord bent to a radius of 4 m */
const curved: Wall = { ...straight, b: { x: 6, z: 0 }, bulge: 4 - Math.sqrt(7) }

const opening = (wall: Wall, spec: Partial<OpeningSpec>): Opening => ({
  id: 'o',
  wallId: wall.id,
  offset: arcLength(wall) / 2,
  flip: false,
  width: 1,
  height: 2.1,
  sill: 0,
  fill: 'none',
  style: 'classic',
  panes: { across: 1, down: 1 },
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'painted', color: '#ffffff' },
  ...spec,
})
const arch = (wall: Wall) => opening(wall, { shape: 'arch', width: 1, height: 2.1, rise: 0.5, fill: 'door' })
const round = (wall: Wall) => opening(wall, { shape: 'round', width: 0.8, height: 0.8, sill: 0.6, fill: 'glass' })

/** A small, fixed run of pseudo-random numbers in 0..1, so the samples are the same every run. */
function randoms(seed: number): () => number {
  let state = seed
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}

/** How far inside a convex, counter-clockwise outline p is; negative outside. */
function depth(corners: readonly Vec2[], p: Vec2): number {
  return Math.min(
    ...corners.flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      return length < 1e-9 ? [] : [((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / length]
    }),
  )
}

/** The prism's bottom and top at `s` metres along the wall, from its corners' heights. */
function heightsAt(prism: Prism, s: number): [number, number] {
  const ss = prism.corners.map((c) => c.s ?? 0)
  const [s0, s1] = [Math.min(...ss), Math.max(...ss)]
  const at = (pick: (i: number) => number) => {
    const ends = [s0, s1].map((end) => {
      const values = prism.corners.flatMap((c, i) => (Math.abs((c.s ?? 0) - end) < 1e-9 ? [pick(i)] : []))
      return values.reduce((sum, v) => sum + v, 0) / values.length
    })
    return s1 - s0 < 1e-12 ? ends[0] : ends[0] + ((ends[1] - ends[0]) * (s - s0)) / (s1 - s0)
  }
  return [at((i) => prism.corners[i].bottom ?? prism.bottom), at((i) => prism.corners[i].top ?? prism.top)]
}

/** Whether a point of the wall's middle plane, `s` along it and `y` up, is wall material; `slack` widens or narrows. */
function inWall(prisms: readonly Prism[], wall: Wall, s: number, y: number, slack: number): boolean {
  const p = pointAt(wall, s)
  return prisms.some((prism) => {
    if (depth(prism.corners, p) < -slack) return false
    const [bottom, top] = heightsAt(prism, closestAlong(wall, p))
    return y > bottom - slack && y < top + slack
  })
}

/** Points inside the outline, at least a millimetre in, as (x, z) of the opening's own frame. */
function pointsInside(spec: OpeningSpec, count: number): Vec2[] {
  const outline = shapeOutline(spec)
  const next = randoms(7)
  const points: Vec2[] = []
  while (points.length < count) {
    const p = { x: (next() - 0.5) * spec.width, z: next() * spec.height }
    if (depth(outline, p) > 0.001) points.push(p)
  }
  return points
}

/** Points 2 cm outside the outline that are still inside its bounding box. */
function pointsOutside(spec: OpeningSpec, count: number): Vec2[] {
  const outline = shapeOutline(spec)
  const next = randoms(11)
  const points: Vec2[] = []
  for (let tries = 0; points.length < count && tries < 100000; tries++) {
    const i = Math.floor(next() * outline.length)
    const [a, b] = [outline[i], outline[(i + 1) % outline.length]]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) continue
    const t = next()
    // Outward is the edge's right hand on a counter-clockwise outline.
    const p = { x: a.x + (b.x - a.x) * t + ((b.z - a.z) / length) * 0.02, z: a.z + (b.z - a.z) * t - ((b.x - a.x) / length) * 0.02 }
    const inBox = Math.abs(p.x) < spec.width / 2 - 0.001 && p.z > 0.001 && p.z < spec.height - 0.001
    if (inBox && depth(outline, p) < -0.019) points.push(p)
  }
  return points
}

describe('the hole of a shaped opening', () => {
  for (const [name, wall, make] of [
    ['an arch on a straight wall', straight, arch],
    ['a round window on a straight wall', straight, round],
    ['an arch on a curved wall', curved, arch],
    ['a round window on a curved wall', curved, round],
  ] as const) {
    it(`leaves no wall inside ${name}, and wall just outside it`, () => {
      const hole = make(wall)
      const prisms = wallPrisms(wall, [hole], 3, [0, 0])
      const inside = pointsInside(hole, 200).filter((p) => inWall(prisms, wall, hole.offset + p.x, hole.sill + p.z, -1e-6))
      expect(inside).toEqual([])
      const outside = pointsOutside(hole, 200)
      expect(outside).toHaveLength(200)
      expect(outside.filter((p) => !inWall(prisms, wall, hole.offset + p.x, hole.sill + p.z, 1e-6))).toEqual([])
    })
  }

  it('cuts the pieces round a round window at a lower band crossing it, each wholly in or out', () => {
    const banded: Wall = { ...straight, band: { left: { height: 1, finish: { kind: 'plaster', color: 'sage' } } } }
    const boxes = boxesFor(banded, [round(banded)], 3, [0, 0])
    expect(bandSplits(banded)).toEqual([1])
    for (const box of boxes) expect(box.top <= 1 + 1e-9 || box.bottom >= 1 - 1e-9).toBe(true)
    // Some pieces round the window end at the band on both sides of it.
    expect(boxes.filter((box) => box.topAt && Math.abs(box.top - 1) < 1e-9).length).toBeGreaterThan(0)
  })

  it('shows the chord of a round window where the plan cut crosses it', () => {
    const hole = round(straight)
    const reaching = (box: WallBox) => box.top >= PLAN_CUT_HEIGHT - 1e-9 && !box.topAt
    const boxes = wallBoxes(4, [hole], PLAN_CUT_HEIGHT, [0, 0]).filter(reaching)
    const left = Math.max(...boxes.filter((box) => box.to <= hole.offset + 1e-9).map((box) => box.to))
    const right = Math.min(...boxes.filter((box) => box.from >= hole.offset - 1e-9).map((box) => box.from))
    const centre = hole.sill + hole.width / 2
    const chord = 2 * Math.sqrt((hole.width / 2) ** 2 - (PLAN_CUT_HEIGHT - centre) ** 2)
    expect(Math.abs(right - left - chord)).toBeLessThan(0.01)
  })

  it('draws the same pieces as before v16 for houses with rect openings only', () => {
    // The fingerprint of the v15 wallBoxes and wallPrisms on the reference houses, taken before this change. v42 (SPEC
    // v42 rule F6) changed it on purpose: free ends reach half a wall past their points ('7289475' before; it is the
    // same with that one rule turned off).
    expect(wallFingerprint()).toBe('ffeb957d')
  })
})

/** A short hash of every reference house's wall boxes and prisms. */
function wallFingerprint(): string {
  let hash = 2166136261
  const feed = (text: string) => {
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  }
  // v42 phase 4 (SPEC v42 P2) only names the faces at the wall's ends and top: read as before (chalk), the pieces are the same.
  const round = (key: string, v: unknown) =>
    typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : key === 'face' && v === 'end' ? 'chalk' : key === 'topFace' && v === 'top' ? undefined : v
  for (const [name, doc] of Object.entries(referenceHouses()) as [string, HouseDoc][]) {
    // The v16 house holds shaped openings on purpose; v17 to v19, v21, v21-lights, v23-street, optical-glass and v44 came after it. The houses before v16 must not change.
    if (name === 'v16' || name === 'v17' || name === 'v18' || name === 'v19' || name === 'v21' || name === 'v21-lights' || name === 'v23-street' || name === 'optical-glass' || name === 'v44') continue
    feed(name)
    const bands = wallBands(doc, doc.levels.at(-1)!.id)
    for (const wall of Object.values(doc.walls)) {
      const openings = Object.values(doc.openings).filter((o) => o.wallId === wall.id)
      // v16 bends every fill with a curved wall; on a straight wall the flag draws nothing different.
      const boxes = wallBoxes(arcLength(wall), openings, 3, [0, 0], 0, bandSplits(wall)).map((box) => {
        const copy = { ...box }
        delete copy.bent
        return copy
      })
      feed(JSON.stringify(boxes, round))
      for (const band of bands.get(wall.id) ?? []) feed(JSON.stringify(wallPrisms(wall, openings, band.top, band.ends, band.bottom), round))
    }
  }
  return hash.toString(16)
}
