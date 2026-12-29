import { BoxGeometry, Color, InstancedMesh, LineSegments, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { drawingAgain, drawWithOutline, OUTLINE_SHOWN, outlinesAgain, renderDataLost, twoOfEachSort } from './outlineAhead'

const shadowsLost = vi.hoisted(() => vi.fn())
vi.mock('../sky/shadowKeeper', () => ({ shadowsLost }))

const box = new BoxGeometry()
const paint = new MeshBasicMaterial()

/** a scene seen by a camera at z = 10 looking at the middle */
function view(...objects: (Mesh | LineSegments)[]) {
  const scene = new Scene()
  scene.add(...objects)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.z = 10
  camera.updateMatrixWorld()
  scene.updateMatrixWorld()
  return [scene, camera] as const
}
const seen = (...objects: (Mesh | LineSegments)[]) => twoOfEachSort(...view(...objects))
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

describe('the meshes of each sort the outline draws in its own way', () => {
  it('are at most two plain ones, two of many copies, two of many coloured copies and two mirrored', () => {
    const [plain, second, copies, tinted, mirrored] = [mesh(), mesh(1), many(), many(), mesh()]
    tinted.setColorAt(0, new Color('red'))
    mirrored.scale.x = -1
    expect(seen(plain, second, mesh(2), copies, tinted, mirrored)).toEqual([[plain, second], [copies], [tinted], [mirrored]])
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
    expect(seen(bare, empty, plain)).toEqual([[plain]])
  })

  it('takes a mesh that three draws wherever the camera looks', () => {
    const everywhere = mesh(500)
    everywhere.frustumCulled = false
    expect(seen(everywhere)).toEqual([[everywhere]])
  })
})

describe('drawing an outline unseen', () => {
  it('has a mesh alone of its sort outlined by one and in the depth of the other, which leaves out what it outlines', () => {
    const [plain, second, mirrored] = [mesh(), mesh(1), mesh()]
    mirrored.scale.x = -1
    const outlines = { soft: { selectedObjects: [] as Mesh[], whole: false }, strong: { selectedObjects: [] as Mesh[], whole: false } }
    const held: Mesh[][] = []
    const draw = (...objects: Mesh[]) => {
      held.length = 0
      outlinesAgain()
      for (let i = 0; i < 2; i++) drawWithOutline(outlines, ...view(...objects), () => held.push([...outlines.soft.selectedObjects, ...outlines.strong.selectedObjects]))
      return held
    }
    expect(draw(plain, second, mirrored)).toEqual([[plain, mirrored], [second]])
    // With nothing to leave to the other, both take what there is.
    expect(draw(plain, mirrored)).toEqual([[plain, mirrored], [plain, mirrored]])
  })

  it('draws all the house for one that waits, also when it shows something, and only in that picture', () => {
    const [plain, second] = [mesh(), mesh(1)]
    const outlines = { soft: { selectedObjects: [] as Mesh[], whole: false }, strong: { selectedObjects: [second], whole: false } }
    const whole: boolean[][] = []
    outlinesAgain()
    for (let i = 0; i < 3; i++) drawWithOutline(outlines, ...view(plain, second), () => whole.push([outlines.soft.whole, outlines.strong.whole]))
    expect(whole).toEqual([[true, false], [false, true], [false, false]])
    expect([outlines.soft.whole, outlines.strong.whole]).toEqual([false, false])
    expect(outlines.strong.selectedObjects).toEqual([second])
  })

  it('v57: leaves the picture after meshes lost their render data to them, then draws each outline and the shadow in one of its own', () => {
    const outlines = { soft: { selectedObjects: [] as Mesh[], whole: false }, strong: { selectedObjects: [] as Mesh[], whole: false } }
    const seenBy = view(mesh(), mesh(1))
    const draw = () => {
      let drew = ''
      shadowsLost.mockClear()
      drawWithOutline(outlines, ...seenBy, () => (drew = [outlines.soft.whole && 'soft', outlines.strong.whole && 'strong', shadowsLost.mock.calls.length && 'shadow'].filter(Boolean).join('+')))
      return [drew, drawingAgain()]
    }
    for (let batch = 0; batch < 2; batch++) {
      renderDataLost()
      // Where nothing draws them, nobody waits for it.
      expect(drawingAgain()).toBe(false)
      expect([draw(), draw(), draw(), draw(), draw()]).toEqual([['', true], ['soft', true], ['strong', true], ['shadow', false], ['', false]])
    }
  })

  it('gives the outline back as it was when the picture fails', () => {
    const scene = new Scene()
    const wall = mesh()
    wall.frustumCulled = false
    scene.add(wall)
    const outlines = { soft: { selectedObjects: [], whole: false }, strong: { selectedObjects: [], whole: false } }
    outlinesAgain()
    const fails = () => {
      expect(OUTLINE_SHOWN.soft.value).toBe(0)
      throw new Error('lost')
    }
    expect(() => drawWithOutline(outlines, scene, new PerspectiveCamera(), fails)).toThrow('lost')
    expect(OUTLINE_SHOWN.soft.value).toBe(5)
    expect(outlines.soft).toEqual({ selectedObjects: [], whole: false })
  })
})
