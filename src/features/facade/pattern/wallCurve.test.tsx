// v38 Part B (SPEC v38 rules 3, 8–10): pattern facades on curved walls. A curved wall side's face is laid out along its
// line (the face `gap` out), each copy standing flat on it; the walker, picking, the card's handles and its hints follow.
import { act } from 'react'
import { InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bottomOf } from '../../../core/levels'
import { facadeLimits } from '../../../core/openingShape'
import { pickOf, partOf } from '../../../core/pick'
import { useHouse } from '../../../core/store'
import type { Facade, FacadePattern, HouseDoc, Side, Vec2, Wall } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { wallSides } from '../../../core/wallFaces'
import { arcLength, arcOf, leftNormalAt, pointAt, polyline } from '../../walls/arc'
import { addOpening, docWith } from '../../walls/testDocs'
import { mountScene, type Rig } from '../../walls/testRig'
import { faceFrame as straightFrame, curvedFacePieces, faceToWorld, worldToFace } from '../card/faceFrame'
import { CURVE_HINT, faceCompass, meetOnCurve, screenCurveHints, wallCurveHints } from '../card/hints'
import { hostFace } from '../card/patternHost'
import { presetNamed } from '../card/presets'
import { CURVE_PIECE, FACE_RADIUS_MIN, facadeWalkerBoxes, faceLine, patternFaceOf } from '../facadeGeometry'
import { FacadeLayer } from '../FacadeLayer'
import { drawnCopies, wallFaceMatrix } from './patternDraw'
import { part, pattern } from './patternTestKit'
import { placeCopies } from './placeCopies'
import { wallBendFrame, wallFaceBend } from './wallBend'
import { meshWrongWay } from './windingTestKit'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const finish = { kind: 'painted' as const, color: 'chalk' as const }
const GAP = 0.05
const layer = (over: Partial<FacadePattern> = {}): Facade => ({
  kind: 'pattern',
  gap: GAP,
  depth: 0.1,
  size: 0.05,
  spacing: 0.15,
  finish,
  pattern: pattern({ cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part({ material: { kind: 'brick', color: '#b5603c' } })] }, jointX: 0.02, ...over }),
})

/** A 4 m chord (a → b along +x) bowing `bulge` metres, with the layer on `side`. Bulge 1: radius 2.5 m. */
function curved(bulge = 1, side: Side = 'left', over: Partial<FacadePattern> = {}): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.walls.w.bulge = bulge
  doc.walls.w.facade = { [side]: layer(over) }
  return doc
}

const centreOf = (wall: Wall) => arcOf(wall)!.center
const radiusAt = (wall: Wall, p: { x: number; z: number }) => Math.hypot(p.x - centreOf(wall).x, p.z - centreOf(wall).z)
/** The angle from the arc's centre, unwrapped toward the wall's start angle. */
const angleAt = (wall: Wall, p: { x: number; z: number }) => {
  const arc = arcOf(wall)!
  let t = Math.atan2(p.z - arc.center.z, p.x - arc.center.x) - arc.startAngle
  while (t > Math.PI) t -= 2 * Math.PI
  while (t < -Math.PI) t += 2 * Math.PI
  return t
}
/** The point of a side's face, `out` metres out of it, at centre-line metres `along`. */
function sidePoint(wall: Wall, side: Side, along: number, out: number): Vec2 {
  const p = pointAt(wall, along)
  const n = leftNormalAt(wall, along)
  const reach = (side === 'left' ? 1 : -1) * (wallSides(wall)[side] + out)
  return { x: p.x + n.x * reach, z: p.z + n.z * reach }
}

beforeEach(() => useUI.setState({ tool: 'select', activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit' }))

async function drawn(doc: HouseDoc): Promise<Rig> {
  useHouse.getState().load(doc)
  return mountScene(<FacadeLayer />)
}
const instanced = (rig: Rig) => rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name.startsWith('facade:'))
const patternMeshes = (rig: Rig) => rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith('facade:'))
/** Waits (a real wait: manifold and the slices run on timers) until `ready` or two seconds pass. */
async function until(ready: () => boolean) {
  for (let i = 0; i < 100 && !ready(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
}
/** Each instance's world matrix (instances keep float32: a micrometre or so). */
const worldMatrices = (mesh: InstancedMesh) =>
  Array.from({ length: mesh.count }, (_, i) => {
    const m = new Matrix4()
    mesh.getMatrixAt(i, m)
    return m.premultiply(mesh.matrixWorld)
  })

describe('the face of a curved wall side (SPEC v38 rule 8)', () => {
  it('its line is the side’s face moved out by the gap: convex on the left of a curve bowing left, concave on its right', () => {
    for (const bulge of [1, -0.8]) {
      const wall = curved(bulge).walls.w
      const mid = arcLength(wall) / 2
      for (const side of ['left', 'right'] as const) {
        const line = faceLine(wall, side, GAP)!
        expect(line.radius).toBeCloseTo(radiusAt(wall, sidePoint(wall, side, mid, GAP)), 9)
        expect(line.ratio).toBeCloseTo(line.radius / arcOf(wall)!.radius, 12)
        // Positive bulge bows left: the left face is the outside of the curve.
        expect(line.ratio > 1).toBe((side === 'left') === bulge > 0)
      }
    }
    expect(faceLine(docWith({ w: [0, 0, 4, 0] }).walls.w, 'left', GAP)).toBeNull()
  })

  it('is |sweep| · R_line long, its openings mapped from the centre line by R_line / R_centre', () => {
    const doc = curved(1, 'right')
    addOpening(doc, 'd', 'w', 2.2, 'door')
    const wall = doc.walls.w
    const { sweep } = arcOf(wall)!
    for (const side of ['left', 'right'] as const) {
      const { radius, ratio } = faceLine(wall, side, GAP)!
      const face = patternFaceOf(doc, wall, side, GAP)
      expect(face.length).toBeCloseTo(Math.abs(sweep) * radius, 9)
      const door = doc.openings.d
      expect(face.openings).toHaveLength(1)
      expect(face.openings[0].x0).toBeCloseTo((door.offset - door.width / 2) * ratio, 9)
      expect(face.openings[0].x1).toBeCloseTo((door.offset + door.width / 2) * ratio, 9)
      expect([face.openings[0].y0, face.openings[0].y1]).toEqual([door.sill, door.sill + door.height])
    }
    // The card measures the same face (side and gap).
    expect(hostFace(doc, { kind: 'wall', wallId: 'w', side: 'right' })).toEqual(patternFaceOf(doc, wall, 'right', GAP))
  })

  it('a straight wall’s face is v36’s whatever the side and gap', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'o', 'w', 2, 'windowSmall')
    expect(patternFaceOf(doc, doc.walls.w, 'right', 0.3)).toEqual(patternFaceOf(doc, doc.walls.w, 'left', 0))
  })

  it('a concave line of FACE_RADIUS_MIN or less has no face: nothing drawn, no boxes, no bend', async () => {
    // A half circle on a 4 m chord has radius 2 m; a 4.1 m thick wall's inside face passes its centre.
    const doc = curved(2, 'right')
    doc.walls.w.thickness = 4.1
    const wall = doc.walls.w
    expect(faceLine(wall, 'right', GAP)!.radius).toBeLessThanOrEqual(FACE_RADIUS_MIN)
    expect(patternFaceOf(doc, wall, 'right', GAP).length).toBe(0)
    expect(wallFaceBend(wall, 'right', GAP, 0)).toBeNull()
    expect(facadeWalkerBoxes(doc, wall, 'right')).toEqual([])
    const rig = await drawn(doc)
    expect(patternMeshes(rig)).toHaveLength(0)
    await rig.unmount()
  })
})

describe('a copy on a curved face stands flat on its line (SPEC v38 rules 1 and 8)', () => {
  it('copy-local (x, 0, gap) is the line’s point x along it; the frame is tangent there and keeps the straight frame’s hand', () => {
    // As on a straight wall, a left face's mirror is its group's (wallBendFrame); each copy's own place keeps its hand.
    for (const bulge of [1, -0.8]) {
      for (const side of ['left', 'right'] as const) {
        const wall = curved(bulge, side).walls.w
        const line = faceLine(wall, side, GAP)!
        const bend = wallFaceBend(wall, side, GAP, 0.3)!
        const end = arcLength(wall) * line.ratio
        const straight = wallFaceMatrix(docWith({ s: [0, 0, 4, 0] }).walls.s, side).determinant()
        for (const x of [0, 0.4, end / 2, end - 0.1, end]) {
          expect(bend.place(x).determinant()).toBeGreaterThan(0)
          const m = wallBendFrame(side).clone().multiply(bend.place(x))
          const p = new Vector3(x, 0, GAP).applyMatrix4(m)
          expect(radiusAt(wall, { x: p.x, z: p.z })).toBeCloseTo(line.radius, 9)
          expect(Math.abs(angleAt(wall, { x: p.x, z: p.z })) * line.radius).toBeCloseTo(x, 9)
          expect(p.y).toBeCloseTo(0.3, 12)
          // The x axis is the tangent: square to the radius there.
          const along = new Vector3().setFromMatrixColumn(m, 0)
          const c = centreOf(wall)
          expect(along.x * (p.x - c.x) + along.z * (p.z - c.z)).toBeCloseTo(0, 9)
          expect(Math.sign(m.determinant())).toBe(Math.sign(straight))
          // A copy's front: out of the curve on the convex side, toward its centre on the concave one.
          const front = new Vector3(x, 0, GAP + 0.1).applyMatrix4(m)
          expect(radiusAt(wall, { x: front.x, z: front.z }) - line.radius).toBeCloseTo(line.ratio > 1 ? 0.1 : -0.1, 2)
        }
      }
    }
  })

  it('a barely curved wall places copies as the straight wall does', () => {
    for (const side of ['left', 'right'] as const) {
      const bent = curved(1e-4, side).walls.w
      const bend = wallFaceBend(bent, side, GAP, 0)!
      const flat = wallFaceMatrix(docWith({ w: [0, 0, 4, 0] }).walls.w, side)
      for (const x of [0.3, 2, 3.7]) {
        const local = new Matrix4().makeTranslation(x, 1, GAP)
        const a = wallBendFrame(side).clone().multiply(bend.place(x)).multiply(local).elements
        const b = flat.clone().multiply(local).elements
        a.forEach((e, k) => expect(e).toBeCloseTo(b[k], 3))
      }
    }
  })
})

describe('drawing on a curved wall (SPEC v38 rule 9; right when B)', () => {
  it('a cell keeps its size and pitch all along the curve on either side: centres a pitch apart along the line', async () => {
    for (const side of ['left', 'right'] as const) {
      const doc = curved(1, side)
      const wall = doc.walls.w
      const line = faceLine(wall, side, GAP)!
      const rig = await drawn(doc)
      const [mesh] = instanced(rig)
      const matrices = worldMatrices(mesh)
      const face = patternFaceOf(doc, wall, side, GAP)
      const p = doc.walls.w.facade![side]!.pattern!
      expect(mesh.count).toBe(drawnCopies(p, face, placeCopies(p, face)).filter((c) => !c.clipped).length)
      // The bottom row, by angle along the wall.
      const positions = matrices.map((m) => new Vector3().setFromMatrixPosition(m))
      const low = Math.min(...positions.map((q) => q.y))
      const row = positions.filter((q) => q.y < low + 1e-6).map((q) => angleAt(wall, { x: q.x, z: q.z }))
      row.sort((u, v) => Math.abs(u) - Math.abs(v))
      expect(row.length).toBeGreaterThan(10)
      for (let i = 1; i < row.length; i++) expect(Math.abs(row[i] - row[i - 1]) * line.radius).toBeCloseTo(0.25 + 0.02, 6)
      // Every copy keeps the part's size: its axes as long as on a straight wall's copies.
      const straight = await (async () => {
        const flat = docWith({ w: [0, 0, 4, 0] })
        flat.walls.w.facade = { [side]: layer() }
        const r = await drawn(flat)
        const m = worldMatrices(instanced(r)[0])[0]
        await r.unmount()
        return m
      })()
      const size = (m: Matrix4) => [0, 1, 2].map((k) => new Vector3().setFromMatrixColumn(m, k).length())
      for (const m of matrices) size(m).forEach((s, k) => expect(s).toBeCloseTo(size(straight)[k], 6))
      await rig.unmount()
    }
  })

  it('openings are skipped or cut as on a straight wall of the same face', async () => {
    for (const atOpenings of ['skip', 'cut'] as const) {
      const doc = curved(1, 'left', { atOpenings })
      addOpening(doc, 'd', 'w', 2.2, 'door')
      const face = patternFaceOf(doc, doc.walls.w, 'left', GAP)
      // A straight wall as long as the face, its door where the face's is.
      const flat = docWith({ w: [0, 0, face.length, 0] })
      addOpening(flat, 'd', 'w', (face.openings[0].x0 + face.openings[0].x1) / 2, 'door')
      flat.openings.d.width = face.openings[0].x1 - face.openings[0].x0
      flat.walls.w.facade = { left: layer({ atOpenings }) }
      expect(patternFaceOf(flat, flat.walls.w, 'left', GAP).openings[0].x0).toBeCloseTo(face.openings[0].x0, 9)
      const counts = async (d: HouseDoc) => {
        const rig = await drawn(d)
        if (atOpenings === 'cut') await until(() => patternMeshes(rig).some((m) => m.name.includes(':cut')))
        const out = { whole: instanced(rig).map((m) => m.count), cut: patternMeshes(rig).filter((m) => m.name.includes(':cut')).length }
        await rig.unmount()
        return out
      }
      const [a, b] = [await counts(doc), await counts(flat)]
      expect(a).toEqual(b)
      if (atOpenings === 'cut') expect(a.cut).toBeGreaterThan(0)
    }
  })

  it('v38 B review: every face, whole copies and cut pieces, turns its front to the viewer as three culls it', async () => {
    for (const bulge of [0, 1, -1]) {
      for (const side of ['left', 'right'] as const) {
        const doc = curved(bulge, side, { atOpenings: 'cut' })
        addOpening(doc, 'd', 'w', 2.2, 'door')
        const rig = await drawn(doc)
        await until(() => patternMeshes(rig).some((m) => m.name.includes(':cut')))
        const meshes = patternMeshes(rig)
        expect(meshes.some((m) => m.name.includes(':cut')), `bulge ${bulge} ${side}: cut pieces`).toBe(true)
        for (const mesh of meshes) expect(meshWrongWay(mesh), `bulge ${bulge} ${side} ${mesh.name}`).toBe(0)
        await rig.unmount()
      }
    }
  })

  it('is picked as that side’s facade, the ray meeting the layer’s front on the curve', async () => {
    for (const side of ['left', 'right'] as const) {
      const doc = curved(1, side)
      const wall = doc.walls.w
      const line = faceLine(wall, side, GAP)!
      const rig = await drawn(doc)
      const c = centreOf(wall)
      // A ray through the curve's middle, from outside the convex face or from the centre toward the concave one.
      const mid = sidePoint(wall, side, arcLength(wall) / 2 + 0.03, 0)
      const dir = new Vector3(mid.x - c.x, 0, mid.z - c.z).normalize()
      const from = line.ratio > 1 ? new Vector3(c.x, 1, c.z).addScaledVector(dir, 6) : new Vector3(c.x, 1, c.z)
      const ray = new Raycaster(from, line.ratio > 1 ? dir.clone().negate() : dir)
      const hit = ray.intersectObjects(patternMeshes(rig), false)[0]
      expect(hit).toBeDefined()
      const r = radiusAt(wall, { x: hit.point.x, z: hit.point.z })
      const front = line.radius + (line.ratio > 1 ? 0.1 : -0.1)
      expect(Math.abs(r - front)).toBeLessThan(0.005)
      // Its normal, turned into the world by the mesh's own frame (the left face's mirror too), faces back at the ray.
      const normal = hit.face!.normal.clone().transformDirection(hit.object.matrixWorld)
      expect(normal.dot(ray.ray.direction)).toBeLessThan(-0.99)
      expect(pickOf(hit.object)).toMatchObject({ selection: { kind: 'wall', id: 'w' } })
      expect(partOf({ object: hit.object, face: null })).toBe(side === 'left' ? 'facadeA' : 'facadeB')
      await rig.unmount()
    }
  })

  it('the walker meets boxes no longer than CURVE_PIECE along the centre line, from the face out to the layer’s depth', () => {
    for (const side of ['left', 'right'] as const) {
      const doc = curved(1, side)
      const wall = doc.walls.w
      const boxes = facadeWalkerBoxes(doc, wall, side)
      const faceRadius = radiusAt(wall, sidePoint(wall, side, 0, 0))
      const outRadius = radiusAt(wall, sidePoint(wall, side, 0, GAP + 0.1))
      const R = arcOf(wall)!.radius
      let swept = 0
      for (const box of boxes) {
        const [a, b, cc, d] = box.corners
        expect(radiusAt(wall, a)).toBeCloseTo(faceRadius, 9)
        expect(radiusAt(wall, b)).toBeCloseTo(faceRadius, 9)
        expect(radiusAt(wall, cc)).toBeCloseTo(outRadius, 9)
        expect(radiusAt(wall, d)).toBeCloseTo(outRadius, 9)
        const span = Math.abs(angleAt(wall, b) - angleAt(wall, a)) * R
        expect(span).toBeLessThanOrEqual(CURVE_PIECE + 1e-9)
        swept += span
      }
      // The pieces cover the wall's whole length (the layer fills the face, ends trimmed).
      expect(swept).toBeCloseTo(arcLength(wall), 6)
      expect(boxes.every((box) => box.y0 === bottomOf(wall))).toBe(true)
    }
  })
})

describe('the card on a curved face (SPEC v38 rule 10)', () => {
  it('handles stand on the line in flat pieces of CURVE_PIECE at most, face metres as the layout’s', () => {
    for (const side of ['left', 'right'] as const) {
      const wall = curved(1, side).walls.w
      const line = faceLine(wall, side, GAP)!
      const pieces = curvedFacePieces(wall, side, GAP, 0.5)
      const end = arcLength(wall) * line.ratio
      expect(pieces).toHaveLength(Math.ceil(end / CURVE_PIECE))
      expect(pieces[0].x0).toBe(0)
      expect(pieces[pieces.length - 1].x1).toBeCloseTo(end, 9)
      const c = centreOf(wall)
      pieces.forEach((piece, i) => {
        if (i > 0) expect(piece.x0).toBe(pieces[i - 1].x1)
        expect(piece.x1 - piece.x0).toBeLessThanOrEqual(CURVE_PIECE + 1e-9)
        const [px, py, pz] = faceToWorld(piece.frame, piece.x0, 0)
        expect(py).toBe(0.5)
        expect(radiusAt(wall, { x: px, z: pz })).toBeCloseTo(line.radius, 9)
        expect(Math.abs(angleAt(wall, { x: px, z: pz })) * line.radius).toBeCloseTo(piece.x0, 9)
        // Out of the face: away from the centre on the convex side, toward it on the concave one.
        const away = piece.frame.out[0] * (px - c.x) + piece.frame.out[1] * (pz - c.z)
        expect(Math.sign(away)).toBe(line.ratio > 1 ? 1 : -1)
        const back = worldToFace(piece.frame, faceToWorld(piece.frame, (piece.x0 + piece.x1) / 2, 1.2, 0.02))
        expect(back.x).toBeCloseTo((piece.x0 + piece.x1) / 2, 9)
        expect(back.y).toBeCloseTo(1.2, 9)
      })
    }
    expect(curvedFacePieces(docWith({ w: [0, 0, 4, 0] }).walls.w, 'left', GAP, 0)).toEqual([])
  })

  it('a barely curved face’s pieces look out as the straight face does', () => {
    for (const side of ['left', 'right'] as const) {
      const [piece] = curvedFacePieces(curved(1e-4, side).walls.w, side, GAP, 0)
      const flat = straightFrame(docWith({ w: [0, 0, 4, 0] }).walls.w, side, 0)!
      piece.frame.out.forEach((v, k) => expect(v).toBeCloseTo(flat.out[k], 3))
      piece.frame.along.forEach((v, k) => expect(v).toBeCloseTo(flat.along[k], 3))
    }
  })

  it('the compass line reads the face’s direction at its middle', () => {
    const wall = curved(1.5).walls.w
    const site = { north: 0, latitude: 35 } as Parameters<typeof faceCompass>[2]
    // a → b runs +x and bows left (−z): the left face looks −z (north) at its middle, the ends turned ±74°.
    expect(faceCompass(wall, 'left', site)).toBe('N')
    expect(faceCompass(wall, 'right', site)).toBe('S')
  })
})

describe('"Hard to build" on the inside of a curve (SPEC v38 rule 3)', () => {
  /** A cell its part fills across: 25 cm wide, 10 cm deep, from the line out. */
  const FULL = { w: 0.25, h: 0.25, d: 0.1, parts: [part({ sx: 0.25, sz: 0.1, z: 0.05 })] }
  const cells = (over: Partial<FacadePattern> = {}) => pattern({ cell: FULL, jointX: 0, ...over })
  /** A part's plan corners: `w` wide about the copy's centre, from the line to `d` out of it. */
  const box = (w: number, d: number): Vec2[] => [-w / 2, w / 2].flatMap((x) => [0, d].map((z) => ({ x, z })))

  it('flat parts meet when their span at the front is wider than a pitch’s angle, more than on a straight line', () => {
    // Parts filling their cells: they meet on a 10 m curve (2.5 mm), only touch on a 40 m one (0.6 mm).
    expect(meetOnCurve(cells(), 10, box(0.25, 0.1), 0)).toBe(true)
    expect(meetOnCurve(cells(), 40, box(0.25, 0.1), 0)).toBe(false)
    // Two centimetres between parts: room enough at 10 m, not at 1 m.
    expect(meetOnCurve(cells(), 10, box(0.23, 0.1), 0)).toBe(false)
    expect(meetOnCurve(cells(), 1, box(0.23, 0.1), 0)).toBe(true)
    // Thin deep fins far apart never meet; pushed toward the centre they meet sooner.
    expect(meetOnCurve(cells({ cell: { ...FULL, w: 0.3 } }), 2.4, box(0.05, 0.3), 0)).toBe(false)
    expect(meetOnCurve(cells(), 40, box(0.25, 0.1), 0.3)).toBe(true)
    // Parts overlapping by design (2 cm on a straight line) count only what the curve adds.
    expect(meetOnCurve(cells(), 40, box(0.27, 0.1), 0)).toBe(false)
    expect(meetOnCurve(cells(), 2.5, box(0.27, 0.1), 0)).toBe(true)
    // Parts reaching past the centre always meet; none never do.
    expect(meetOnCurve(cells(), 0.05, box(0.25, 0.1), 0)).toBe(true)
    expect(meetOnCurve(cells(), 1, [], 0)).toBe(false)
  })

  it('v38 B review: measured on the parts drawn, not the cell’s box: sparse presets stay quiet, touching tiles speak', () => {
    const SAG = 2 * (1 - Math.cos(Math.PI / 4))
    const balcony = [{ x: 0, z: 0 }, ...polyline({ a: { x: 1.5, z: 0 }, b: { x: 3.5, z: 2 }, bulge: SAG })]
    const said = (name: string) => {
      const preset = presetNamed(name)
      if (!preset || !('make' in preset)) throw new Error(name)
      const facade = facadeLimits(preset.make())
      const doc = docWith({ w: [0, 0, 4, 0] })
      doc.walls.w.bulge = 1
      return [wallCurveHints(facade, doc.walls.w, 'right').length > 0, screenCurveHints(facade.pattern!, balcony).length > 0]
    }
    for (const name of ['Fins', 'Slats', 'Glass blocks', 'Stack']) expect(said(name), name).toEqual([false, false])
    expect(said('Sawtooth tiles')).toEqual([true, true])
  })

  it('a curved wall says so on its concave face only', () => {
    for (const bulge of [1, -1]) {
      const doc = curved(bulge, 'left', { jointX: 0, cell: FULL })
      doc.walls.w.facade!.right = doc.walls.w.facade!.left
      const concave = bulge > 0 ? 'right' : 'left'
      for (const side of ['left', 'right'] as const) {
        expect(wallCurveHints(doc.walls.w.facade![side]!, doc.walls.w, side)).toEqual(side === concave ? [CURVE_HINT] : [])
      }
    }
    // Wide joints on the same wall: nothing to say.
    const roomy = curved(1, 'right', { jointX: 0.05, cell: FULL })
    expect(wallCurveHints(roomy.walls.w.facade!.right!, roomy.walls.w, 'right')).toEqual([])
    // A straight wall: nothing.
    const flat = docWith({ w: [0, 0, 4, 0] })
    expect(wallCurveHints(layer({ jointX: 0, cell: FULL }), flat.walls.w, 'right')).toEqual([])
  })

  it('v38 B review: the inside face counts as inside even standing on the centre line; a face too tight to carry a pattern says only that', () => {
    // A 1 m chord bowing 0.5 m (radius 0.5 m) whose thickness lies all to its left: the right face is the centre line.
    const doc = docWith({ w: [0, 0, 1, 0] })
    Object.assign(doc.walls.w, { bulge: 0.5, thickness: 0.2, offset: 0.1 })
    const flush = { ...layer({ jointX: 0, cell: FULL }), gap: 0 }
    expect(faceLine(doc.walls.w, 'right', 0)!.ratio).toBeCloseTo(1, 12)
    expect(wallCurveHints(flush, doc.walls.w, 'right')).toEqual([CURVE_HINT])
    expect(wallCurveHints(flush, doc.walls.w, 'left')).toEqual([])
    const tight = curved(2, 'right', { jointX: 0, cell: FULL })
    tight.walls.w.thickness = 4.1
    expect(wallCurveHints(tight.walls.w.facade!.right!, tight.walls.w, 'right')).toEqual([])
  })

  it('v38 B review: a screen’s bend is as tight as the drawing turns it, over the shorter segment', () => {
    // A 3 m leg, then 0.3 m turning 9°: one stretch; the copies there turn over 0.3 m, a radius of 1.9 m (not 10.5 m).
    const turn = (9 * Math.PI) / 180
    const nodes = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3 + 0.3 * Math.cos(turn), z: 0.3 * Math.sin(turn) }]
    const deep = cells({ cell: { w: 0.25, h: 0.25, d: 0.2, parts: [part({ sx: 0.25, sz: 0.2, z: 0.1 })] }, jointX: 0.005 })
    expect(screenCurveHints(deep, nodes)).toEqual([CURVE_HINT])
  })

  it('a screen says so where a stretch bends tightly; its square corners do not', () => {
    const arc = Array.from({ length: 13 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 24), z: Math.sin((i * Math.PI) / 24) }))
    expect(screenCurveHints(cells(), arc)).toEqual([CURVE_HINT])
    expect(screenCurveHints(cells(), [{ x: 0, z: 0 }, { x: 4, z: 0 }])).toEqual([])
    expect(screenCurveHints(cells(), [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }])).toEqual([])
    // A wide curve with roomy joints: nothing.
    const wide = arc.map((p) => ({ x: p.x * 30, z: p.z * 30 }))
    expect(screenCurveHints(cells({ jointX: 0.03 }), wide)).toEqual([])
  })
})
