import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Scene, type Intersection } from 'three'
import { describe, expect, it } from 'vitest'
import { pickData } from '../../core/pick'
import { bodyRaycast } from '../../features/furniture/furniturePick'
import { createView } from './view'

/** a 100 px canvas at (10, 20) on the page, seen from straight above */
function setup() {
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  camera.position.set(0, 20, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const scene = new Scene()
  const view = createView(
    () => ({ camera, scene, raycaster: new Raycaster() }),
    () => ({ left: 10, top: 20, width: 100, height: 100 }),
  )
  const box = (parent: Group | Scene, y: number, material = new MeshBasicMaterial()) => {
    const mesh = new Mesh(new BoxGeometry(2, 0.1, 2), material)
    mesh.position.y = y
    parent.add(mesh)
    scene.updateMatrixWorld(true)
    return mesh
  }
  return { scene, view, box }
}

/** the page point over the middle of the canvas */
const middle = { x: 60, y: 70 }
const wall = (id: string) => ({ selection: { kind: 'wall' as const, id } })

function tagged(scene: Scene, id: string) {
  const group = new Group()
  group.userData = pickData(wall(id))
  scene.add(group)
  return group
}

describe('under', () => {
  it('takes the nearest tagged object, past untagged scenery', () => {
    const { scene, view, box } = setup()
    box(scene, 3)
    box(tagged(scene, 'low'), 0)
    box(tagged(scene, 'high'), 1)
    const found = view.under(middle)
    expect(found).toMatchObject({ handle: false, tag: wall('high') })
    expect(found.point!.x).toBeCloseTo(0)
  })

  it('finds a node dot inside a tagged object to be a handle', () => {
    const { scene, view, box } = setup()
    const floor = tagged(scene, 'floor')
    box(floor, 0)
    box(floor, 0.5, new MeshBasicMaterial({ depthTest: false }))
    expect(view.under(middle).handle).toBe(true)
  })

  it('finds an unseen mesh that puts itself before all else to be a handle, from behind a wall too', () => {
    const { scene, view, box } = setup()
    box(tagged(scene, 'w'), 3)
    const plus = box(scene, 2, new MeshBasicMaterial({ visible: false }))
    plus.raycast = function (this: Mesh, raycaster, hits) {
      const own: Intersection[] = []
      Mesh.prototype.raycast.call(this, raycaster, own)
      if (own.length) hits.push({ ...own[0], distance: 0.01 })
    }
    expect(view.under(middle).handle).toBe(true)
  })

  it('finds no handle in a part of the house with a raycast of its own, nor in a wall hung over the plan', () => {
    const { scene, view, box } = setup()
    const piece = { selection: { kind: 'furniture' as const, id: 'sofa' } }
    const sofa = box(scene, 1)
    sofa.userData = pickData(piece)
    sofa.raycast = bodyRaycast({ width: 2, depth: 2, height: 0.1 })
    expect(view.under(middle)).toMatchObject({ handle: false, tag: piece })
    const copies = new InstancedMesh(new BoxGeometry(2, 0.1, 2), new MeshBasicMaterial(), 1)
    copies.setMatrixAt(0, new Matrix4())
    copies.raycast = InstancedMesh.prototype.raycast
    copies.position.y = 2
    tagged(scene, 'copy').add(copies)
    scene.updateMatrixWorld(true)
    expect(view.under(middle)).toMatchObject({ handle: false, tag: wall('copy') })
    box(tagged(scene, 'hung'), 3, new MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false })).name = 'hanging-footprint'
    expect(view.under(middle)).toMatchObject({ handle: false, tag: wall('hung') })
  })

  it('finds nothing off to the side', () => {
    const { scene, view, box } = setup()
    box(tagged(scene, 'w'), 0)
    expect(view.under({ x: 11, y: 21 })).toEqual({ handle: false, ring: false, tag: null, point: null })
  })
})

describe('screen and plan', () => {
  it('goes there and back, and gives nothing behind the camera', () => {
    const { view } = setup()
    const screen = view.project({ x: 3, y: 0, z: -2 })!
    const back = view.onPlane(screen, 0)!
    expect(back.x).toBeCloseTo(3)
    expect(back.z).toBeCloseTo(-2)
    expect(view.project({ x: 0, y: 30, z: 0 })).toBeNull()
    expect(view.onPlane(middle, 40)).toBeNull()
  })
})
