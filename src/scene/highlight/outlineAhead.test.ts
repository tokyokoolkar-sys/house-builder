import { BoxGeometry, InstancedMesh, LineSegments, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { drawWithOutline, oneOfEachSort, OUTLINE_SHOWN, outlinesAgain } from './outlineAhead'

const box = new BoxGeometry()
const paint = new MeshBasicMaterial()

/** a scene seen by a camera at z = 10 looking at the middle */
function seen(...objects: (Mesh | LineSegments)[]) {
  const scene = new Scene()
  scene.add(...objects)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.z = 10
  camera.updateMatrixWorld()
  scene.updateMatrixWorld()
  return oneOfEachSort(scene, camera)
}
const mesh = (x = 0) => {
  const made = new Mesh(box, paint)
  made.position.x = x
  return made
}
const many = () => {
  const made = new InstancedMesh(box, paint, 2)
  made.setMatrixAt(0, new Matrix4())
  made.setMatrixAt(1, new Matrix4().makeTranslation(1, 0, 0))
  return made
}

describe('one mesh of each sort the outline draws in its own way', () => {
  it('takes one plain mesh, one of many copies and one mirrored, however many there are', () => {
    const [plain, copies, mirrored] = [mesh(), many(), mesh()]
    mirrored.scale.x = -1
    expect(seen(plain, mesh(1), copies, many(), mirrored)).toEqual([plain, copies, mirrored])
  })

  it('leaves out what is not drawn: hidden, in a hidden group, out of view, on another layer, lines, and a paint that shows nothing', () => {
    const hidden = mesh()
    hidden.visible = false
    const inside = mesh()
    const group = mesh()
    group.visible = false
    group.add(inside)
    const unseen = new Mesh(box, new MeshBasicMaterial({ visible: false }))
    const elsewhere = mesh()
    elsewhere.layers.set(4)
    expect(seen(hidden, group, mesh(500), new LineSegments(box, paint), unseen, elsewhere)).toEqual([])
  })

  it('passes over a mesh with no paint', () => {
    const [bare, empty, plain] = [mesh(), mesh(), mesh()]
    bare.material = null as never
    empty.material = [] as never
    expect(seen(bare, empty, plain)).toEqual([plain])
  })

  it('takes a mesh that three draws wherever the camera looks', () => {
    const everywhere = mesh(500)
    everywhere.frustumCulled = false
    expect(seen(everywhere)).toEqual([everywhere])
  })
})

describe('drawing an outline unseen', () => {
  it('gives the outline back as it was when the picture fails', () => {
    const scene = new Scene()
    const wall = mesh()
    wall.frustumCulled = false
    scene.add(wall)
    const outlines = { soft: { selectedObjects: [] }, strong: { selectedObjects: [] } }
    outlinesAgain()
    const fails = () => {
      expect(OUTLINE_SHOWN.soft.value).toBe(0)
      throw new Error('lost')
    }
    expect(() => drawWithOutline(outlines, scene, new PerspectiveCamera(), fails)).toThrow('lost')
    expect(OUTLINE_SHOWN.soft.value).toBe(5)
    expect(outlines.soft.selectedObjects).toEqual([])
  })
})
