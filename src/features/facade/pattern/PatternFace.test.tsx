// v36 (SPEC v36 rules 7 and 8): a pattern face as drawn: its instanced meshes, their matrices and colours, the cut
// copies once ready, and the outer boxes rays hit.
import { act } from 'react'
import { Color, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Object3D } from 'three'
import { describe, expect, it } from 'vitest'
import type { FacadePattern } from '../../../core/types'
import { mountScene, type Rig } from '../../walls/testRig'
import { PatternFace } from './PatternFace'
import { instanceMatrix } from './patternDraw'
import { shadedColor } from './patternMaterials'
import { part, pattern } from './patternTestKit'
import { placeCopies } from './placeCopies'

/** A 2 × 1.5 face with a window from x 0.8 to 1.2, y 0.5 to 1. */
const face = { length: 2, height: 1.5, openings: [{ x0: 0.8, y0: 0.5, x1: 1.2, y1: 1 }] }
/** Two parts, a brick box and a panel whose holes open up the face (two open bins); 0.3 × 0.3 cells, cut at openings. */
const twoParts = (): FacadePattern =>
  pattern({
    cell: {
      w: 0.3,
      h: 0.3,
      d: 0.1,
      parts: [
        part({ material: { kind: 'brick', color: '#b5603c' } }),
        part({ kind: 'panel', z: 0.09, sx: 0.28, sy: 0.28, sz: 0.01, holes: { shape: 'round', pitch: 0.05, open: 0.3 }, material: { kind: 'aluminium', color: '#c0c4c8' } }),
      ],
    },
    atOpenings: 'cut',
    rules: [
      { property: 'open', driver: { kind: 'height' }, min: 0.2, max: 0.6, ease: 'step' },
      { property: 'shade', driver: { kind: 'wave', direction: 0, length: 1, phase: 0 }, min: -0.4, max: 0.4, ease: 'linear' },
      { property: 'push', driver: { kind: 'constant', value: 1 }, min: 0, max: 0.02, ease: 'linear' },
    ],
  })

const instanced = (rig: Rig) => rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)
const named = (rig: Rig, prefix: string) => rig.find((o): o is Mesh => o instanceof Mesh && o.name.startsWith(prefix))

async function mount(p: FacadePattern, hit = true, frame = new Matrix4()) {
  return mountScene(<PatternFace pattern={p} length={face.length} height={face.height} openings={face.openings} frame={frame} look="new" keyPrefix="t" gap={0.05} hit={{ on: hit, userData: { tag: 1 } }} />)
}

/** Waits (a real wait: manifold and the slices run on timers) until `ready` or two seconds pass. */
async function until(ready: () => boolean) {
  for (let i = 0; i < 100 && !ready(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
}

describe('PatternFace (SPEC v36 rule 7)', () => {
  it('draws each part’s whole copies as instances: placeCopies less the clipped ones, per part', async () => {
    const p = twoParts()
    const copies = placeCopies(p, face)
    const whole = copies.filter((c) => !c.clipped).length
    expect(copies.some((c) => c.clipped)).toBe(true)
    const rig = await mount(p)
    const meshes = instanced(rig)
    const count = (prefix: string) => meshes.filter((m) => m.name === prefix).reduce((sum, m) => sum + m.count, 0)
    expect(count('t:part0')).toBe(whole)
    expect(count('t:part1')).toBe(whole)
    // The panel's copies are drawn by their open ratio's bin: two of them here.
    expect(meshes.filter((m) => m.name === 't:part1')).toHaveLength(2)
    expect(meshes.every((m) => m.castShadow && m.receiveShadow)).toBe(true)
    await rig.unmount()
  })

  it('places and paints each instance: the copy’s matrix times the part’s, its colour shaded', async () => {
    const p = twoParts()
    const rig = await mount(p)
    const brick = instanced(rig).find((m) => m.name === 't:part0')!
    const first = placeCopies(p, face).filter((c) => !c.clipped)[3]
    const matrix = new Matrix4()
    brick.getMatrixAt(3, matrix)
    // Instance matrices are kept in 32-bit floats.
    expect(matrix.elements.map((v) => +v.toFixed(6))).toEqual(instanceMatrix(first, p.cell.parts[0], 0.05).elements.map((v) => +v.toFixed(6)))
    const colour = new Color()
    brick.getColorAt(3, colour)
    expect(colour.toArray().map((v) => +v.toFixed(5))).toEqual(shadedColor('#b5603c', first.shade).toArray().map((v) => +v.toFixed(5)))
    await rig.unmount()
  })

  it('draws the clipped copies cut once their pieces are ready, in vertex colours', async () => {
    const rig = await mount(twoParts())
    await until(() => named(rig, 't:cut').length >= 2)
    const cut = named(rig, 't:cut')
    expect(cut.map((m) => m.name).sort()).toEqual(['t:cut0', 't:cut1', 't:cut1'])
    for (const mesh of cut) {
      expect(mesh.geometry.getAttribute('color').count).toBe(mesh.geometry.getAttribute('position').count)
      expect((mesh.material as { vertexColors: boolean }).vertexColors).toBe(true)
      // Nothing of a cut copy reaches into the window's clear rectangle.
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const inside = position.getX(i) > 0.75 + 1e-6 && position.getX(i) < 1.25 - 1e-6 && position.getY(i) > 0.45 + 1e-6 && position.getY(i) < 1.05 - 1e-6
        expect(inside).toBe(false)
      }
    }
    await rig.unmount()
  })

  it('lays no whole copy over the window', async () => {
    const rig = await mount(twoParts())
    for (const mesh of instanced(rig)) {
      mesh.geometry.computeBoundingBox()
      for (let i = 0; i < mesh.count; i++) {
        const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld.clone().multiply(new Matrix4().copy(instanceAt(mesh, i))))
        const meets = box.min.x < 1.25 && box.max.x > 0.75 && box.min.y < 1.05 && box.max.y > 0.45
        expect(meets).toBe(false)
      }
    }
    await rig.unmount()
  })

  it('rays meet the layer’s outer box, not its triangles, and only while hit is on', async () => {
    const p = twoParts()
    // Mirrored, as a wall's left face is: x along, z out of the face toward −z.
    const frame = new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, -1))
    const rig = await mount(p, true, frame)
    const ray = new Raycaster(new Vector3(0.4, 0.2, -5), new Vector3(0, 0, 1))
    const hits = ray.intersectObjects(instanced(rig) as Object3D[], false)
    expect(hits.length).toBeGreaterThan(0)
    // The box's front: gap 0.05 + depth 0.1 + push 0.02 out of the face, which faces −z here.
    expect(hits[0].point.z).toBeCloseTo(-0.17, 9)
    expect(hits[0].object.userData).toEqual({ tag: 1 })
    // Through the window, between the runs, the ray meets nothing.
    expect(new Raycaster(new Vector3(1, 0.75, -5), new Vector3(0, 0, 1)).intersectObjects(instanced(rig), false)).toHaveLength(0)
    await rig.unmount()
    const off = await mount(p, false, frame)
    expect(ray.intersectObjects(instanced(off), false)).toHaveLength(0)
    await off.unmount()
  })

  it('a cell with no parts draws nothing', async () => {
    const rig = await mount(pattern({ cell: { w: 0.3, h: 0.3, d: 0.1, parts: [] } }))
    expect(named(rig, 't:')).toHaveLength(0)
    await rig.unmount()
  })
})

function instanceAt(mesh: InstancedMesh, i: number): Matrix4 {
  const m = new Matrix4()
  mesh.getMatrixAt(i, m)
  return m
}
