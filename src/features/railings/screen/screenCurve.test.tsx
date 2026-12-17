// v38 Part A (SPEC v38 rules 1, 2, 5, 6 and 7): a screen along a curve. Its line is cut into stretches only at bends over
// RAILING_CORNER_TURN; on a bent stretch each copy stands flat on the line under its centre, along its tangent, so a
// curve cuts no more copies than a straight line of the same length; copies cut at a stretch's end meet on the line.
import { act } from 'react'
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../../core/constants'
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { facadeLimits } from '../../../core/openingShape'
import { useHouse } from '../../../core/store'
import type { Facade, HouseDoc, Railing, Vec2 } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { hostWindows } from '../../facade/card/patternHost'
import { patternCounts } from '../../facade/card/patternFace'
import { presetNamed } from '../../facade/card/presets'
import { mergePieces } from '../../facade/pattern/cutCopies'
import { polylineBend } from '../../facade/pattern/faceBend'
import { bentBoxes, boxRaycast } from '../../facade/pattern/patternDraw'
import { meshWrongWay } from '../../facade/pattern/windingTestKit'
import { polyline } from '../../walls/arc'
import { mountScene } from '../../walls/testRig'
import { RailingMeshes } from '../RailingMeshes'
import { screenDraws, segmentMatrix } from './screenDraw'
import { screenFace, screenSegments, screenStretches } from './screenFace'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

/** The user's balcony: a 1.5 m straight, then a quarter circle of 2 m radius tangent to it. */
const SAGITTA = 2 * (1 - Math.cos(Math.PI / 4))
const BALCONY: Vec2[] = [{ x: 0, z: 0 }, ...polyline({ a: { x: 1.5, z: 0 }, b: { x: 3.5, z: 2 }, bulge: SAGITTA })]
const LENGTH = 1.5 + Math.PI
const STRAIGHT: Vec2[] = [{ x: 0, z: 0 }, { x: LENGTH, z: 0 }]

const layer = (name: string): Facade => {
  const preset = presetNamed(name)
  if (!preset || !('make' in preset)) throw new Error(name)
  return facadeLimits(preset.make())
}
const screen = (nodes: Vec2[], name = 'Wave', over: Partial<Railing> = {}): Railing => ({
  id: 's',
  levelId: GROUND_LEVEL_ID,
  nodes,
  kind: 'screen',
  height: 2.4,
  finish: DEFAULT_FINISH.steel(),
  facade: layer(name),
  ...over,
})
const docOf = (...railings: Railing[]): HouseDoc => ({ ...emptyDoc(), railings: Object.fromEntries(railings.map((r) => [r.id, r])) })

/** The point `along` metres down a polyline from its first node. */
function pointOn(nodes: readonly Vec2[], along: number): Vec2 {
  let left = along
  for (let i = 1; i < nodes.length; i++) {
    const length = Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].z - nodes[i - 1].z)
    if (left <= length || i === nodes.length - 1) {
      const t = left / length
      return { x: nodes[i - 1].x + (nodes[i].x - nodes[i - 1].x) * t, z: nodes[i - 1].z + (nodes[i].z - nodes[i - 1].z) * t }
    }
    left -= length
  }
  return nodes[0]
}

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: GROUND_LEVEL_ID })
})

describe('stretches (SPEC v38 rule 5)', () => {
  it('a straight run bending into a tangent curve is one stretch; a square corner makes two', () => {
    expect(screenStretches(screenSegments(BALCONY))).toHaveLength(1)
    const L = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]
    expect(screenStretches(screenSegments(L)).map(({ s0, s1 }) => [s0, s1])).toEqual([[0, 3], [3, 5]])
  })

  it('a kink of 8° stays in its stretch; one of 12° cuts it', () => {
    const kinked = (degrees: number) => {
      const r = (degrees * Math.PI) / 180
      return [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2 + 2 * Math.cos(r), z: 2 * Math.sin(r) }]
    }
    expect(screenStretches(screenSegments(kinked(8)))).toHaveLength(1)
    expect(screenStretches(screenSegments(kinked(12)))).toHaveLength(2)
  })

  it('a curve into a square corner: the curve is one stretch, the leg after the corner another', () => {
    const last = BALCONY[BALCONY.length - 1]
    const nodes = [...BALCONY, { x: last.x - 2, z: last.z }]
    const stretches = screenStretches(screenSegments(nodes))
    expect(stretches).toHaveLength(2)
    expect(stretches[0].s1).toBeCloseTo(screenFace(screen(BALCONY)).length, 9)
  })
})

describe('a bent stretch’s placing (SPEC v38 rules 1 and 6)', () => {
  it('on one segment it is the segment’s v36 frame, at any copy', () => {
    const [segment] = screenSegments([{ x: 1, z: 2 }, { x: 4, z: 6 }])
    const bend = polylineBend([segment.a, segment.b], segment.s0, 0.7, 0.04)
    const frame = segmentMatrix(segment, 0.7, 0.08)
    for (const x of [-1, 0, 1.3, 5, 7]) bend.place(x).elements.forEach((e, k) => expect(e).toBeCloseTo(frame.elements[k], 12))
  })

  it('stands each copy on the line under its centre, along the tangent there, the cells centred on the line', () => {
    const bend = polylineBend(BALCONY, 0, 0, 0.05)
    for (const x of [0.4, 1.5, 2.2, 3.0, 4.1]) {
      const m = bend.place(x)
      const centre = new Vector3(x, 1, 0.05).applyMatrix4(m)
      const on = pointOn(BALCONY, x)
      expect(Math.hypot(centre.x - on.x, centre.z - on.z)).toBeLessThan(1e-9)
      expect(centre.y).toBeCloseTo(1, 12)
      // On the arc (past the straight) the tangent is the circle's, within the sampling's half step (1.5°).
      if (x > 1.6) {
        const angle = (x - 1.5) / 2
        const along = new Vector3(1, 0, 0).transformDirection(m)
        expect(along.x * Math.cos(angle) + along.z * Math.sin(angle)).toBeGreaterThan(Math.cos((1.5 * Math.PI) / 180))
      }
    }
  })

  it('turns evenly, as the circle does (0.5 rad a metre), and the straight keeps its own direction', () => {
    const bend = polylineBend(BALCONY, 0, 0, 0)
    const along = (x: number) => new Vector3(1, 0, 0).transformDirection(bend.place(x))
    let previous = along(1.4)
    for (let x = 1.41; x < 4.6; x += 0.01) {
      const next = along(x)
      expect(next.angleTo(previous)).toBeLessThan(0.01 * 0.5 * 1.15)
      previous = next
    }
    // A long straight segment beside the curve turns only in its last half-sample (under 5 cm).
    expect(along(1.44).x).toBe(1)
  })

  it('past its ends the line carries straight on along its end segment', () => {
    const bend = polylineBend(BALCONY, 0, 0, 0)
    const [before, end] = BALCONY.slice(-2)
    const run = Math.hypot(end.x - before.x, end.z - before.z)
    const total = screenFace(screen(BALCONY)).length
    const beyond = new Vector3(total + 0.3, 0, 0).applyMatrix4(bend.place(total + 0.3))
    expect(beyond.x).toBeCloseTo(end.x + ((end.x - before.x) / run) * 0.3, 9)
    expect(beyond.z).toBeCloseTo(end.z + ((end.z - before.z) / run) * 0.3, 9)
  })
})

describe('a screen along a curve, as drawn (SPEC v38 rule 5; Right when A)', () => {
  it('cuts as many copies as on a straight line of the same length, where v36 cut most of them', () => {
    for (const name of ['Wave', 'Glass blocks', 'Terracotta rods', 'Slats', 'Fins']) {
      const count = (nodes: Vec2[]) => {
        const r = screen(nodes, name)
        return patternCounts(r.facade!.pattern!, screenFace(r), hostWindows(docOf(r), { kind: 'railing', railingId: 's' })!)
      }
      const curved = count(BALCONY)
      const straight = count(STRAIGHT)
      expect(curved, name).toEqual(straight)
    }
  })

  it('one face for the whole curve, its copies on the line under their centres', () => {
    const draws = screenDraws(screen(BALCONY, 'Glass blocks'), 0)
    expect(draws).toHaveLength(1)
    const [draw] = draws
    expect(draw.bend).not.toBeNull()
    expect(draw.drawn.cut).toHaveLength(0)
    const d = draw.pattern.cell.d
    for (const copy of draw.drawn.copies) {
      const centre = new Vector3(copy.x, copy.y, d / 2).applyMatrix4(draw.place(copy))
      const on = pointOn(BALCONY, copy.x)
      expect(Math.hypot(centre.x - on.x, centre.z - on.z)).toBeLessThan(1e-9)
    }
  })

  it('a straight stretch is drawn with its segment’s frame and no bend, as v36', () => {
    const draws = screenDraws(screen([{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]), 0)
    expect(draws.map((draw) => draw.bend)).toEqual([null, null])
  })

  it('a copy cut where a curve meets a square corner: its two halves meet on the line at the corner', () => {
    const last = BALCONY[BALCONY.length - 1]
    const r = screen([...BALCONY, { x: last.x - 2, z: last.z }], 'Terracotta rods')
    const [curve, leg] = screenDraws(r, 0)
    const crossing = curve.drawn.cut.find((copy) => leg.drawn.cut.some((other) => other.x === copy.x && other.y === copy.y))!
    expect(crossing).toBeDefined()
    // The face point at the joint, on the cells' centre plane: the same world point from either side.
    const d = curve.pattern.cell.d
    const joint = new Vector3(curve.window.x1, crossing.y, d / 2)
    const fromCurve = joint.clone().applyMatrix4(curve.place(crossing))
    const fromLeg = joint.clone().applyMatrix4(leg.place(crossing))
    expect(fromCurve.distanceTo(fromLeg)).toBeLessThan(1e-6)
    expect(Math.hypot(fromCurve.x - last.x, fromCurve.z - last.z)).toBeLessThan(1e-6)
  })

  it('v38 B review: every face of a screen, straight or bent, whole or cut, turns its front to the viewer', async () => {
    for (const nodes of [STRAIGHT, BALCONY]) {
      useHouse.getState().load(docOf(screen(nodes, 'Wave')))
      const rig = await mountScene(<RailingMeshes />)
      const isCut = (o: Mesh) => /^screen:s:\d+:cut/.test(o.name)
      for (let i = 0; i < 100 && !rig.find((o): o is Mesh => o instanceof Mesh && isCut(o)).length; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
      const meshes = rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('screen:s:'))
      expect(meshes.some(isCut)).toBe(true)
      for (const mesh of meshes) expect(meshWrongWay(mesh), `${nodes.length} nodes ${mesh.name}`).toBe(0)
      await rig.unmount()
    }
  })

  it('draws one face of meshes for the whole curve, each copy where screenDraws places it', async () => {
    useHouse.getState().load(docOf(screen(BALCONY, 'Glass blocks')))
    const rig = await mountScene(<RailingMeshes />)
    const parts = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name.startsWith('screen:s:'))
    expect(parts.map((m) => m.name)).toEqual(['screen:s:0:part0'])
    const cut = rig.find((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh) && /^screen:s:\d+:cut/.test(o.name))
    expect(cut).toHaveLength(0)
    const [draw] = screenDraws(screen(BALCONY, 'Glass blocks'), 0)
    const whole = draw.drawn.copies.filter((copy) => !copy.clipped)
    expect(parts[0].count).toBe(whole.length)
    const got = new Matrix4()
    parts[0].getMatrixAt(whole.length - 1, got)
    const centre = new Vector3().setFromMatrixPosition(got.premultiply(parts[0].matrixWorld))
    const copy = whole[whole.length - 1]
    const want = new Vector3(copy.x, copy.y, draw.pattern.cell.d / 2).applyMatrix4(draw.place(copy))
    expect(centre.distanceTo(want)).toBeLessThan(0.05)
    await rig.unmount()
  })

  it('a click on the curved part selects the screen; Measure meets the bent outer boxes on the line', async () => {
    useHouse.getState().load(docOf(screen(BALCONY, 'Glass blocks')))
    const rig = await mountScene(<RailingMeshes />)
    // Out from the circle's centre (1.5, 2) at 45°: the curve's middle, on the line.
    const mid = { x: 1.5 + 2 * Math.sin(Math.PI / 4), z: 2 - 2 * Math.cos(Math.PI / 4) }
    const part = rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === 'screen:s:0:part0')[0]
    const outward = new Vector3(Math.sin(Math.PI / 4), 0, -Math.cos(Math.PI / 4))
    const from = new Vector3(mid.x, 1.2, mid.z).addScaledVector(outward, 4)
    const hits = new Raycaster(from, outward.clone().negate()).intersectObject(part, false)
    expect(hits.length).toBeGreaterThan(0)
    // The first hit is the outer box's near face: about half the cell's depth out of the line.
    const d = layer('Glass blocks').pattern!.cell.d
    expect(hits[0].point.distanceTo(new Vector3(mid.x, 1.2, mid.z))).toBeCloseTo(d / 2, 2)
    await rig.click([mid.x + outward.x * 0.01, 1.2, mid.z + outward.z * 0.01])
    expect(useUI.getState().selection).toEqual({ kind: 'railing', id: 's' })
    await rig.unmount()
  })
})

describe('placing helpers (SPEC v38 rules 1 and 2)', () => {
  it('a cut piece with a place is moved by it, its normals turned with it', () => {
    const piece = new BufferGeometry()
    piece.setAttribute('position', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), 3))
    piece.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3))
    piece.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2))
    const place = new Matrix4().makeRotationY(Math.PI / 2).setPosition(5, 0, 0)
    const merged = mergePieces([{ piece, color: [1, 0, 0] }, { piece, color: [0, 1, 0], place }])!
    const p = merged.getAttribute('position')
    const n = merged.getAttribute('normal')
    expect([p.getX(0), p.getY(0), p.getZ(0)]).toEqual([1, 0, 0])
    expect(p.getX(3)).toBeCloseTo(5, 6)
    expect(p.getZ(3)).toBeCloseTo(-1, 6)
    expect(n.getX(3)).toBeCloseTo(1, 6)
    expect(n.getZ(3)).toBeCloseTo(0, 6)
  })

  it('a bent face’s outer box is broken at the line’s nodes, each piece placed at its middle', () => {
    const bend = polylineBend(BALCONY, 0, 0, 0)
    const boxes = bentBoxes([{ x0: 0, x1: LENGTH, y0: 0, y1: 2.4, depth: 0.1 }], bend)
    expect(boxes).toHaveLength(BALCONY.length - 1)
    // Each reaches a little into the next (closing the wedge between flat pieces), never past the face's own ends.
    expect(boxes[0].x0).toBe(0)
    expect(boxes[0].x1).toBeGreaterThan(1.5)
    expect(boxes[0].x1).toBeLessThan(1.5 + 0.1 * Math.tan((1.5 * Math.PI) / 180) + 0.0011)
    expect(boxes[boxes.length - 1].x1).toBe(LENGTH)
    const holder = new Mesh()
    holder.raycast = boxRaycast(boxes)
    holder.updateMatrixWorld()
    // At the curve's end the face looks in, towards the circle's centre: its box stands inside the line, so a ray from
    // outside meets the box's back on the line, facing out.
    const hits = new Raycaster(new Vector3(3.5 + 3, 1, 1.99), new Vector3(-1, 0, 0)).intersectObject(holder, false)
    expect(hits[0].point.x).toBeCloseTo(3.5, 3)
    expect(hits[0].face!.normal.x).toBeCloseTo(1, 3)
  })
})
