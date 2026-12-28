// The handles' drawing: one rim and one face, whatever number of pieces they are made of.
import { BoxGeometry, ConeGeometry, CylinderGeometry, Mesh, TorusGeometry, Vector3, type BufferGeometry } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isMesh, mountScene, type Rig } from '../features/walls/testRig'
import { HandleDrawing, type HandlePiece } from './HandleParts'

const PIECES: HandlePiece[] = [
  { solid: 'box', size: [0.34, 0.3, 0.2], at: [0.1, 0, -0.2], turn: [0.3, 0.8, -0.4] },
  { solid: 'rod', radius: 0.1, length: 0.6, at: [0, 0.3, 0] },
  { solid: 'cone', radius: 0.28, length: 0.42, at: [0.28, 0, 0.44], turn: [0, 0, -Math.PI / 2] },
  { solid: 'arc', radius: 0.44, tube: 0.07, sweep: 2.6, at: [0, 0.1, 0], turn: [Math.PI / 2, 0, 1.1] },
]
/** Each piece on its own, grown by `by`, as a mesh for each of them drew it. */
const alone = (by: number): BufferGeometry[] => [
  new BoxGeometry(0.34 + 2 * by, 0.3 + 2 * by, 0.2 + 2 * by),
  new CylinderGeometry(0.1 + by, 0.1 + by, 0.6, 12),
  new ConeGeometry(0.28 + 1.5 * by, 0.42 + 2.5 * by, 16),
  new TorusGeometry(0.44, 0.07 + by, 10, 28, 2.6),
]

/** The corners of a mesh's triangles one after the other, where they stand in the scene. */
function corners(mesh: Mesh): number[] {
  mesh.updateWorldMatrix(true, false)
  const position = mesh.geometry.getAttribute('position')
  return Array.from(mesh.geometry.index!.array).flatMap((i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).toArray())
}

let rig: Rig
beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

describe('HandleDrawing', () => {
  const drawn = (order: number) => rig.find(isMesh).filter((mesh) => mesh.renderOrder === order)

  it.each([['rim', 10, 0.06], ['face', 11, 0]] as const)('draws the %s of all pieces as one mesh, every triangle where a mesh of its own had it', async (_what, order, by) => {
    rig = await mountScene(<HandleDrawing pieces={PIECES} color="#ffffff" />)
    const want = alone(by).flatMap((geometry, i) => {
      const mesh = new Mesh(geometry)
      mesh.position.set(...PIECES[i].at)
      mesh.rotation.set(...(PIECES[i].turn ?? [0, 0, 0]))
      return corners(mesh)
    })
    expect(drawn(order)).toHaveLength(1)
    const have = corners(drawn(order)[0])
    expect(have).toHaveLength(want.length)
    expect(Math.max(...have.map((value, i) => Math.abs(value - want[i])))).toBeLessThan(1e-6)
  })

  it('makes the shapes once and keeps them when a handle goes', async () => {
    const two = (n: number) => Array.from({ length: n }, (_, i) => <HandleDrawing key={i} pieces={PIECES} color="#ffffff" />)
    rig = await mountScene(<>{two(2)}</>)
    const shapes = drawn(11).map((mesh) => mesh.geometry)
    expect(shapes).toHaveLength(2)
    expect(shapes[0]).toBe(shapes[1])
    const gone = vi.fn()
    shapes[0].addEventListener('dispose', gone)
    await rig.render(<>{two(1)}</>)
    // React Three Fiber lets go of what a mesh had some time after it.
    await new Promise((done) => setTimeout(done, 50))
    expect(drawn(11)).toHaveLength(1)
    expect(gone).not.toHaveBeenCalled()
  })
})
