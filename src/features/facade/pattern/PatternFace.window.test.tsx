// v36 (SPEC v36 rule 14, decision 2): PatternFace's window, a stretch of a face laid out whole (a screen's segment).
// Without one a face draws as before; with one, copies outside it are left out, copies crossing its edge are cut there
// (so a copy across a joint shows on both sides, each cut to its own), and the drivers run on from the whole face.
import { act } from 'react'
import { Box3, InstancedMesh, Matrix4, Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import type { FacadePattern } from '../../../core/types'
import { mountScene, type Rig } from '../../walls/testRig'
import { PatternFace } from './PatternFace'
import { instanceMatrix } from './patternDraw'
import { pattern } from './patternTestKit'
import { placeCopies } from './placeCopies'

/** A 2 × 0.5 face of 0.25 cells (fixed size: 8 across, 2 up), each copy pushed by a wave along the face. */
const face = { length: 2, height: 0.5, openings: [] }
const waved = (): FacadePattern => pattern({ rules: [{ property: 'push', driver: { kind: 'wave', direction: 0, length: 2, phase: 0 }, min: 0, max: 0.1, ease: 'linear' }] })
/** The joint: the copy centred at 1.125 (its box from 1.025 to 1.225) crosses it. */
const JOINT = 1.1

const instancesOf = (rig: Rig, name: string) =>
  rig.find((o): o is InstancedMesh => o instanceof InstancedMesh && o.name === name).flatMap((mesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new Matrix4()
      mesh.getMatrixAt(i, matrix)
      return matrix.elements.map((v) => +v.toFixed(5))
    }),
  )
const cutBox = (rig: Rig, name: string): Box3 | null => {
  const meshes = rig.find((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh) && o.name === name)
  if (!meshes.length) return null
  const box = new Box3()
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox()
    box.union(mesh.geometry.boundingBox!)
  }
  return box
}
const expected = (p: FacadePattern, keep: (x: number) => boolean) =>
  placeCopies(p, face)
    .filter((copy) => keep(copy.x))
    .map((copy) => instanceMatrix(copy, p.cell.parts[0], 0).elements.map((v) => +v.toFixed(5)))

async function until(ready: () => boolean) {
  for (let i = 0; i < 100 && !ready(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
}

const faceOf = (p: FacadePattern, keyPrefix: string, window?: { x0: number; x1: number }) => (
  <PatternFace pattern={p} length={face.length} height={face.height} openings={face.openings} frame={new Matrix4()} look="new" keyPrefix={keyPrefix} window={window} />
)

describe('PatternFace’s window (SPEC v36 rule 14)', () => {
  it('a face given no window (a wall) draws every copy whole, as before; a window over the whole face draws the same', async () => {
    const p = waved()
    const rig = await mountScene(
      <>
        {faceOf(p, 'none')}
        {faceOf(p, 'whole', { x0: -1, x1: 3 })}
      </>,
    )
    const all = expected(p, () => true)
    expect(instancesOf(rig, 'none:part0')).toEqual(all)
    expect(instancesOf(rig, 'whole:part0')).toEqual(all)
    expect(cutBox(rig, 'none:cut0')).toBeNull()
    await rig.unmount()
  })

  it('a copy crossing a joint is drawn cut on both sides, each to its own; the rest whole on one side only', async () => {
    const p = waved()
    const rig = await mountScene(
      <>
        {faceOf(p, 'a', { x0: 0, x1: JOINT })}
        {faceOf(p, 'b', { x0: JOINT, x1: face.length })}
      </>,
    )
    // Whole on one side: those clear of the joint, on their own side of it.
    expect(instancesOf(rig, 'a:part0')).toEqual(expected(p, (x) => x < 1))
    expect(instancesOf(rig, 'b:part0')).toEqual(expected(p, (x) => x > 1.2))
    await until(() => cutBox(rig, 'a:cut0') !== null && cutBox(rig, 'b:cut0') !== null)
    const a = cutBox(rig, 'a:cut0')!
    const b = cutBox(rig, 'b:cut0')!
    // The two copies at 1.125 (one per row), cut at the joint: a keeps 1.025..1.1, b keeps 1.1..1.225.
    expect(a.min.x).toBeCloseTo(1.025, 3)
    expect(a.max.x).toBeCloseTo(JOINT, 3)
    expect(b.min.x).toBeCloseTo(JOINT, 3)
    expect(b.max.x).toBeCloseTo(1.225, 3)
    await rig.unmount()
  })

  it('drivers run on across the joint: the far side’s copies are the whole face’s, not a layout begun again', async () => {
    const p = waved()
    const rig = await mountScene(faceOf(p, 'b', { x0: JOINT, x1: face.length }))
    const drawn = instancesOf(rig, 'b:part0')
    // Begun again at the joint, the far side would repeat the face's first copies (pushed as at x 0.125 and on).
    const restarted = placeCopies(p, { ...face, length: face.length - JOINT }).map((copy) => instanceMatrix({ ...copy, x: copy.x + JOINT }, p.cell.parts[0], 0).elements.map((v) => +v.toFixed(5)))
    expect(drawn).toEqual(expected(p, (x) => x > 1.2))
    expect(drawn).not.toEqual(restarted.slice(0, drawn.length))
    // The pushes differ along the face, so the test means something.
    expect(new Set(placeCopies(p, face).map((copy) => copy.push.toFixed(4))).size).toBeGreaterThan(2)
    await rig.unmount()
  })
})
