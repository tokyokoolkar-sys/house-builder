// v49 (round 2 Q6, round 3 Q5): a pitch handle in the middle of each slope, halfway between its low edge and its high
// one: which each style gets, that each sits on the slope it sets (after a mirror too), its own field's range in whole
// degrees, and what a drag asks for.
import { describe, expect, it } from 'vitest'
import { MANSARD_PITCH_MAX, ROOF_PITCH_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { mirrorGroup } from '../../core/groupActions'
import { levelTop } from '../../core/levels'
import '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape, RoofStyle, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { at, docWith } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { asMansard } from './mansard'
import { dragRun, MIN_REACH, pitchAfterDrag, pitchHandles, pitchRule, pitchValue, withPitch, type PitchHandleSpec, type PitchKind } from './pitchHandles'
import { newRoof, roofOutlineOfRoom } from './room'
import { roofFacesOf } from './roofEdges'
import { roofSurfaceAt } from './surface'
import { toolChoices } from './toolChoices'

const SIX_BY_FOUR: Record<string, [number, number, number, number]> = { s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] }

/** A 6 × 4 room (or `walls`) on `levelId`, its roof in `style` sitting on it, as the Roof tool's Room mode makes it. */
function house(style: RoofStyle, patch: Partial<RoofShape> = {}, levelId = 'ground', walls = SIX_BY_FOUR): HouseDoc {
  const doc = docWith(walls)
  if (levelId !== 'ground') {
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: levelId, height: 2.8 },
    ]
    for (const wall of Object.values(doc.walls)) wall.levelId = levelId
  }
  const room = roomsFor(doc, levelId)[0]
  const made = newRoof('r', roofOutlineOfRoom(room.outline), { ...toolChoices(), levelId, style })
  doc.roofs.r = { ...(style === 'mansard' ? asMansard(made) : made), ...patch }
  return doc
}
const handlesOf = (doc: HouseDoc, roof = doc.roofs.r): PitchHandleSpec[] => pitchHandles(roof, levelTop(doc, roof.levelId), roofFacesOf(doc, roof))
const kinds = (doc: HouseDoc) => handlesOf(doc).map((handle) => handle.kind)

/** The slope's angle under a handle, read off the roof's drawn top a little way each side of it along `way`. */
function slopeAt(doc: HouseDoc, p: Vec2): number {
  const top = (q: Vec2) => roofSurfaceAt(doc, doc.roofs.r, q)?.top ?? NaN
  const d = 0.01
  const gx = (top({ x: p.x + d, z: p.z }) - top({ x: p.x - d, z: p.z })) / (2 * d)
  const gz = (top({ x: p.x, z: p.z + d }) - top({ x: p.x, z: p.z - d })) / (2 * d)
  return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI
}

describe('v49: the pitch handles each style gets', () => {
  it.each<[RoofStyle, PitchKind[]]>([
    ['gable', ['a', 'b']],
    ['butterfly', ['a', 'b']],
    ['shed', ['a']],
    ['hip', ['a']],
    ['mansard', ['lower', 'upper']],
    ['flat', []],
  ])('a %s: %j', (style, expected) => {
    expect(kinds(house(style))).toEqual(expected)
  })

  it('a cone none (its apex arrow sets its pitch), and a gable drawn flat none', () => {
    const round = docWith({ a: [0, 0, 4, 0], b: [4, 0, 0, 0] })
    round.walls.a = { ...round.walls.a, bulge: 2 }
    round.walls.b = { ...round.walls.b, bulge: 2 }
    const room = roomsFor(round, 'ground')[0]
    round.roofs.r = newRoof('r', roofOutlineOfRoom(room.outline), { ...toolChoices(), levelId: 'ground', style: 'cone' })
    expect(kinds(round)).toEqual([])
    // Two neighbouring points together (mid-drag) leave a gable no ridge direction: it draws flat, no slope to hold one.
    const folded = docWith({})
    folded.roofs.r = { ...house('gable').roofs.r, nodes: [at(0, 0), at(6, 0), at(6, 0), at(0, 4)] }
    expect(kinds(folded)).toEqual([])
  })
})

describe('v49: where a pitch handle sits', () => {
  it.each<[string, RoofStyle, Partial<RoofShape>, string]>([
    ['a gable', 'gable', { pitchDeg: 30, pitchDegB: 45 }, 'ground'],
    ['a gable, ridge the other way, lifted 0.5 m, upstairs', 'gable', { pitchDeg: 30, pitchDegB: 45, ridgeAlongFirstEdge: false, baseOffset: 0.5 }, 'l1'],
    ['a butterfly', 'butterfly', { pitchDeg: 20, pitchDegB: 35 }, 'ground'],
    ['a shed', 'shed', { pitchDeg: 25, highEdge: 1 }, 'ground'],
    ['a hip, upstairs, lowered', 'hip', { pitchDeg: 40, baseOffset: -0.2 }, 'l1'],
    ['a mansard', 'mansard', { pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 30 }, 'ground'],
  ])('on its slope, at its pitch: %s', (_, style, patch, levelId) => {
    const doc = house(style, patch, levelId)
    const handles = handlesOf(doc)
    expect(handles.length).toBeGreaterThan(0)
    for (const handle of handles) {
      expect(roofSurfaceAt(doc, doc.roofs.r, handle.at)?.top).toBeCloseTo(handle.at.y, 6)
      expect(slopeAt(doc, handle.at)).toBeCloseTo(pitchValue(doc.roofs.r, handle.kind), 3)
    }
  })

  it('halfway between the eave and the ridge, halfway along the slope', () => {
    // The outline's first edge runs along z (6,0 to 6,4), so the ridge runs along z at x = 3; each eave lies 3 m out,
    // then half a 15 cm wall to its outer face, then the 0.3 m overhang: 3.375 m from the ridge on the plan.
    const doc = house('gable', { pitchDeg: 35, pitchDegB: 35, overhangs: [0.3, 0.3, 0.3, 0.3] })
    expect(doc.roofs.r.nodes[0]).toEqual(at(6, 0))
    const handles = handlesOf(doc)
    for (const handle of handles) {
      expect(handle.at.z).toBeCloseTo(2, 9)
      expect(Math.abs(handle.at.x - 3)).toBeCloseTo(3.375 / 2, 9)
      expect(handle.run).toBeCloseTo(3.375 / 2, 9)
    }
    expect(handles.map((handle) => Math.sign(handle.at.x - 3)).sort()).toEqual([-1, 1])
    // The other way, the ridge along x at z = 2: 2 + 0.075 + 0.3 out.
    const turned = house('gable', { pitchDeg: 35, pitchDegB: 35, overhangs: [0.3, 0.3, 0.3, 0.3], ridgeAlongFirstEdge: false })
    for (const handle of handlesOf(turned)) {
      expect(handle.at.x).toBeCloseTo(3, 9)
      expect(Math.abs(handle.at.z - 2)).toBeCloseTo(2.375 / 2, 9)
    }
  })

  it('stays on the slope it sets after the roof is mirrored with its walls', () => {
    for (const style of ['gable', 'butterfly'] as const) {
      const doc = house(style, { pitchDeg: 30, pitchDegB: 45 })
      useHouse.getState().load(doc)
      useUI.getState().setTool('select')
      useUI.getState().setSelected([{ kind: 'roof', id: 'r' }, ...['s', 'e', 'n', 'w'].map((id) => ({ kind: 'wall' as const, id }))])
      expect(mirrorGroup('z')).toBe(true)
      const mirrored = useHouse.getState().doc
      for (const handle of handlesOf(mirrored)) expect(slopeAt(mirrored, handle.at)).toBeCloseTo(pitchValue(mirrored.roofs.r, handle.kind), 3)
    }
  })
})

describe('v49: what a pitch handle sets', () => {
  it("keeps its own field's range, in whole degrees with Shift too", () => {
    expect(pitchRule('a')).toMatchObject({ min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, step: 1, fineStep: 1 })
    expect(pitchRule('b')).toMatchObject({ min: ROOF_PITCH_MIN, max: ROOF_PITCH_MAX, step: 1, fineStep: 1 })
    expect(pitchRule('lower')).toMatchObject({ max: MANSARD_PITCH_MAX, step: 1, fineStep: 1 })
    expect(pitchRule('upper')).toMatchObject({ max: ROOF_PITCH_MAX, step: 1, fineStep: 1 })
  })

  it('sets its own slope only: A or B on a gable, every slope on a hip, the lower or upper on a mansard', () => {
    const gable = house('gable', { pitchDeg: 30, pitchDegB: 45 }).roofs.r
    expect(withPitch(gable, 'a', 40)).toMatchObject({ pitchDeg: 40, pitchDegB: 45 })
    expect(withPitch(gable, 'b', 20)).toMatchObject({ pitchDeg: 30, pitchDegB: 20 })
    expect(withPitch(house('hip').roofs.r, 'a', 50)).toMatchObject({ pitchDeg: 50, pitchDegB: 50 })
    const mansard = house('mansard').roofs.r
    expect(withPitch(mansard, 'lower', 72)).toMatchObject({ pitchDeg: 72, pitchDegB: 72, pitchDegUpper: mansard.pitchDegUpper })
    expect(withPitch(mansard, 'upper', 25)).toMatchObject({ pitchDeg: mansard.pitchDeg, pitchDegUpper: 25 })
  })

  it('asks for the pitch that lifts the handle by the pointer: a rise of its run is one more tan', () => {
    expect(pitchAfterDrag(45, 0, 2)).toBeCloseTo(45, 9)
    expect(pitchAfterDrag(45, 2, 2)).toBeCloseTo((Math.atan(2) * 180) / Math.PI, 9)
    expect(pitchAfterDrag(30, -1, 2)).toBeLessThan(30)
  })
})

describe('v49: the reviewer\'s cases', () => {
  // An L whose long wing is 1.2 m deep: its south slope is the largest lower plane, its upper part a strip 1 cm deep.
  const NARROW_WING: Record<string, [number, number, number, number]> = {
    a: [0, 0, 14, 0], b: [14, 0, 14, 1.2], c: [14, 1.2, 4, 1.2], d: [4, 1.2, 4, 8], e: [4, 8, 0, 8], f: [0, 8, 0, 0],
  }

  it("puts a mansard's upper handle on its own largest upper slope, never on a strip", () => {
    const doc = house('mansard', {}, 'ground', NARROW_WING)
    const handles = handlesOf(doc)
    expect(handles.map((handle) => handle.kind)).toEqual(['lower', 'upper'])
    for (const handle of handles) {
      expect(handle.run / Math.cos((pitchValue(doc.roofs.r, handle.kind) * Math.PI) / 180)).toBeGreaterThanOrEqual(MIN_REACH)
      expect(slopeAt(doc, handle.at)).toBeCloseTo(pitchValue(doc.roofs.r, handle.kind), 3)
    }
  })

  it('gives no handle to a slope reaching less than MIN_REACH up it to the ball (a break near the apex)', () => {
    const handles = handlesOf(house('mansard', { breakHeight: 5 }))
    expect(handles.map((handle) => handle.kind)).toEqual(['lower'])
  })

  it('keeps the ball of a steep slope tall enough to see, however little plan it covers (a mansard at 75)', () => {
    const doc = house('mansard', { pitchDeg: 75, pitchDegB: 75, breakHeight: 0.8, overhangs: [0.1, 0.1, 0.1, 0.1] })
    const [lower] = handlesOf(doc)
    expect(lower.kind).toBe('lower')
    expect(lower.run).toBeLessThan(0.2)
  })

  it.each<[string, RoofStyle, Partial<RoofShape>]>([
    ['a gable', 'gable', { pitchDeg: 30, pitchDegB: 30 }],
    ['a gable at its limit', 'gable', { pitchDeg: 60, pitchDegB: 30 }],
    ['a shed', 'shed', { pitchDeg: 30 }],
    ['a hip', 'hip', { pitchDeg: 30 }],
    ['a butterfly', 'butterfly', { pitchDeg: 20, pitchDegB: 30 }],
    ['a mansard', 'mansard', {}],
  ])('holds the slope where the handle was pressed to the pointer: %s', (_, style, patch) => {
    const doc = house(style, patch)
    const top = levelTop(doc, 'ground')
    const faces = roofFacesOf(doc, doc.roofs.r)
    for (const handle of pitchHandles(doc.roofs.r, top, faces)) {
      const start = pitchValue(doc.roofs.r, handle.kind)
      const lift = start >= pitchRule(handle.kind).max ? -0.3 : 0.3
      const pitch = pitchAfterDrag(start, lift, dragRun(doc.roofs.r, top, handle.kind, faces))
      const after = { ...doc, roofs: { r: withPitch(doc.roofs.r, handle.kind, pitch) } }
      // The slope turns about a line, so its rise there is linear in its tan, but for its thickness square to it.
      expect(Math.abs(roofSurfaceAt(after, after.roofs.r, handle.at)!.top - handle.at.y - lift)).toBeLessThan(0.005)
    }
  })
})
