// The sun's shadow is drawn again when something in it changed, and only then (SPEC v51 rule 1).
import { BoxGeometry, DirectionalLight, DoubleSide, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PointLight, Scene, Texture, Vector3, type Camera, type WebGLRenderer } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { castersChangedAt, keepShadow, shadowsLost } from './shadowKeeper'
import { createStreetLight, STREET_LAYER } from './streetShadow'

let scene: Scene
let sun: DirectionalLight
let house: Group
let wall: Mesh<BoxGeometry, MeshStandardMaterial>
let floor: Mesh<BoxGeometry, MeshStandardMaterial>
let many: InstancedMesh
let onChange: ReturnType<typeof vi.fn<(house: boolean) => void>>
let stop: () => void

/** One frame as three draws it: the matrices, the hook, then the shadow where it is asked for. Says whether it was drawn. */
function frame(): boolean {
  scene.updateMatrixWorld()
  scene.onBeforeRender(null as unknown as WebGLRenderer, scene, null as unknown as Camera, null as never, null as never, null as never)
  const drawn = sun.shadow.autoUpdate || sun.shadow.needsUpdate
  sun.shadow.needsUpdate = false
  sun.shadow.map ??= {} as never
  return drawn
}

beforeEach(() => {
  scene = new Scene()
  sun = new DirectionalLight()
  sun.position.set(5, 10, 5)
  house = new Group()
  wall = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  wall.castShadow = true
  floor = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
  floor.receiveShadow = true
  many = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 3)
  many.castShadow = true
  house.add(wall, floor, many)
  scene.add(sun, house)
  onChange = vi.fn<(house: boolean) => void>()
  stop = keepShadow(sun, scene, onChange)
  // The first frame has no map yet, the second finds the one just made.
  frame()
  frame()
  onChange.mockClear()
})

describe('a scene where nothing casts a new shadow', () => {
  it('draws the shadow first, then not again', () => {
    expect([frame(), frame(), frame()]).toEqual([false, false, false])
    expect(onChange).not.toHaveBeenCalled()
  })

  it.each([
    ['a thing that casts none moves', () => floor.position.set(1, 0, 0)],
    ['another light changes', () => scene.add(new PointLight())],
    ['a colour changes', () => wall.material.color.set('red')],
    ['the picture on a wall without holes changes', () => (wall.material.map = new Texture())],
  ])('nor when %s', (_, change) => {
    change()
    expect(frame()).toBe(false)
  })
})

it('v57: is looked over with the picture of the house alone, not with the outlines\' own drawings of the scene', () => {
  wall.position.set(1, 0, 0)
  scene.name = 'Outline [ Non-Selected Objects Pass ]'
  expect(frame()).toBe(false)
  scene.name = ''
  expect(frame()).toBe(true)
})

describe('each change of the shadow draws it in the same frame, once', () => {
  const holes = () => {
    wall.material.alphaMap = new Texture()
  }
  it.each<[string, () => void]>([
    ['a thing moves', () => wall.position.set(1, 0, 0)],
    ['the group it is in moves', () => house.position.set(0, 0, 2)],
    ['it turns', () => wall.rotation.set(0, 0.3, 0)],
    ['it is hidden', () => (wall.visible = false)],
    ['its group is hidden', () => (house.visible = false)],
    ['it stops casting', () => (wall.castShadow = false)],
    ['another begins to', () => (floor.castShadow = true)],
    ['it goes', () => house.remove(wall)],
    ['one comes', () => house.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())).children.at(-1)!.castShadow = true],
    ['one is swapped for another just like it', () => {
      const next = wall.clone()
      house.remove(wall)
      house.add(next)
    }],
    ['its shape is another', () => (wall.geometry = new BoxGeometry(2, 1, 1))],
    ['its shape is another with as many corners, as a wall let go elsewhere', () => (wall.geometry = new BoxGeometry(1, 1, 1))],
    ['its corners are joined another way', () => wall.geometry.setIndex([0, 1, 2])],
    ['its shape is changed in place', () => (wall.geometry.attributes.position.needsUpdate = true)],
    ['less of its shape is drawn', () => wall.geometry.setDrawRange(0, 6)],
    ['its material is another', () => (wall.material = new MeshStandardMaterial({ side: DoubleSide }))],
    ['its material is hidden', () => (wall.material.visible = false)],
    ['it gets holes', holes],
    ['one of many moves', () => {
      many.setMatrixAt(1, new Matrix4().makeTranslation(1, 2, 3))
      many.instanceMatrix.needsUpdate = true
    }],
    ['fewer of many are drawn', () => (many.count = 2)],
    ['the sun moves', () => sun.position.set(-5, 10, 5)],
    ['its target moves', () => {
      sun.target.position.set(1, 0, 0)
      sun.target.updateMatrixWorld()
    }],
    ['the box it covers grows', () => {
      sun.shadow.camera.left = -40
      sun.shadow.camera.updateProjectionMatrix()
    }],
    ['its map is a new one', () => (sun.shadow.map = {} as never)],
  ])('%s', (_, change) => {
    change()
    expect([frame(), frame()]).toEqual([true, false])
  })

  it.each([[false], [true]])("v57: not the index Bounced light's search tree gives a shape without one (groups %s), but every change after it", (groups) => {
    wall.geometry = new BoxGeometry().toNonIndexed() as BoxGeometry
    if (!groups) wall.geometry.clearGroups()
    expect([frame(), frame()]).toEqual([true, false])
    new MeshBVH(wall.geometry)
    expect(wall.geometry.index?.count).toBe(36)
    expect([frame(), frame()]).toEqual([false, false])
    wall.geometry.attributes.position.needsUpdate = true
    expect([frame(), frame()]).toEqual([true, false])
    wall.geometry.index!.needsUpdate = true
    expect([frame(), frame()]).toEqual([true, false])
    // As the wall let go once more: a new shape with as many corners, without an index.
    wall.geometry = new BoxGeometry().toNonIndexed() as BoxGeometry
    expect([frame(), frame()]).toEqual([true, false])
  })

  it('a WebGL context given back, its pictures empty', () => {
    stop()
    const canvas = new EventTarget()
    stop = keepShadow(sun, scene, onChange, canvas)
    frame()
    expect([frame(), frame()]).toEqual([false, false])
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    expect([frame(), frame()]).toEqual([true, false])
    stop()
    canvas.dispatchEvent(new Event('webglcontextrestored'))
    // the shadow's first drawing, and the one given back; none after it was let go
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('not the versions WebGL counts by itself for a see-through material with two sides', () => {
    wall.material = new MeshStandardMaterial({ side: DoubleSide, transparent: true })
    expect(frame()).toBe(true)
    wall.material.needsUpdate = true
    expect(frame()).toBe(false)
    wall.material.side = FrontSide
    expect(frame()).toBe(true)
  })

  it('holes whose picture arrives later are drawn when it does', () => {
    holes()
    frame()
    wall.material.alphaMap!.needsUpdate = true
    expect([frame(), frame()]).toEqual([true, false])
  })
})

it('says when something changed, and gives the shadow back to three when it stops', () => {
  wall.position.set(3, 0, 0)
  frame()
  expect(onChange).toHaveBeenCalledTimes(1)
  stop()
  expect([frame(), frame()]).toEqual([true, true])
})

it('tells a change of the house from one of the sun alone, which leaves the sun rays\' map of the roofs as it is', () => {
  sun.position.set(-5, 10, 5)
  frame()
  expect(onChange).toHaveBeenLastCalledWith(false)
  sun.position.set(5, 10, 5)
  wall.position.set(3, 0, 0)
  frame()
  expect(onChange).toHaveBeenLastCalledWith(true)
})

it('a second sun in the place of the first keeps its own shadow', () => {
  stop()
  scene.remove(sun)
  sun = new DirectionalLight()
  scene.add(sun)
  stop = keepShadow(sun, scene)
  expect([frame(), frame(), frame()]).toEqual([true, true, false])
})

describe("the street's own shadow (SPEC v53 rules 2, 3, 6)", () => {
  let street: DirectionalLight
  let neighbour: Mesh<BoxGeometry, MeshStandardMaterial>

  /** One frame: whether the house's shadow was drawn, and whether the street's. */
  function both(): [boolean, boolean] {
    const house = frame()
    const its = street.shadow.needsUpdate
    street.shadow.needsUpdate = false
    street.shadow.map ??= {} as never
    return [house, its]
  }

  beforeEach(() => {
    stop()
    street = createStreetLight()
    neighbour = new Mesh(new BoxGeometry(6, 12, 10), new MeshStandardMaterial())
    neighbour.position.set(20, 6, 0)
    neighbour.castShadow = true
    neighbour.layers.set(STREET_LAYER)
    scene.add(neighbour)
    stop = keepShadow(sun, scene, onChange, undefined, street)
    both()
    both()
    onChange.mockClear()
  })

  it('is drawn once, then not again while nothing changes', () => {
    expect([both(), both()]).toEqual([[false, false], [false, false]])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('v57: is drawn once more, as the house\'s is, when what they were drawn with was thrown away, and nothing is said to have changed', () => {
    const before = castersChangedAt()
    shadowsLost()
    expect([both(), both()]).toEqual([[true, true], [false, false]])
    expect(onChange).not.toHaveBeenCalled()
    expect(castersChangedAt()).toBe(before)
  })

  it.each<[string, () => void]>([
    ['a wall moves', () => wall.position.set(1, 0, 0)],
    ['a part comes', () => (house.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())).children.at(-1)!.castShadow = true)],
    ["the sun's light steps back for a larger house, shining the same way", () => {
      sun.target.position.set(0.1, 0.7, 0.3)
      sun.position.copy(sun.target.position).add({ x: 5 * 3.3, y: 10 * 3.3, z: 5 * 3.3 })
      sun.target.updateMatrixWorld()
    }],
  ])('nor when %s, which draws the house\'s alone', (_, change) => {
    change()
    expect([both(), both()]).toEqual([[true, false], [false, false]])
  })

  it.each<[string, () => void]>([
    ['a neighbour comes, goes or moves', () => neighbour.position.set(22, 6, 0)],
    ['the street is taken away', () => scene.remove(neighbour)],
    ['a neighbour is to be set up, and casts nothing', () => (neighbour.count = 0)],
  ])("is drawn alone when %s, and the rays are not told the house changed", (_, change) => {
    change()
    expect([both(), both()]).toEqual([[false, true], [false, false]])
    expect(onChange.mock.calls).toEqual([[false]])
  })

  it('is drawn with the house\'s when the sun moves', () => {
    sun.position.set(-5, 10, 5)
    expect([both(), both()]).toEqual([[true, true], [false, false]])
  })

  it('covers every corner of what casts, from the side the sun stands on', () => {
    const covered = () => {
      street.shadow.updateMatrices(street)
      const { matrix } = street.shadow
      return [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => {
        const at = new Vector3(neighbour.position.x + 3 * x, 6 + 6 * y, neighbour.position.z + 5 * z).applyMatrix4(matrix)
        return [at.x, at.y, at.z].every((v) => v >= 0 && v <= 1)
      })))
    }
    expect(covered()).toEqual(Array(8).fill(true))
    const [to, its] = [sun, street].map((light) => light.position.clone().sub(light.target.position).normalize())
    expect(its.distanceTo(to)).toBeLessThan(1e-9)
    neighbour.position.set(-40, 6, 8)
    both()
    expect(covered()).toEqual(Array(8).fill(true))
  })
})

it('v55: tells when something that casts last changed, and not of the sun alone', () => {
  frame()
  const first = castersChangedAt()
  sun.position.x += 1
  frame()
  frame()
  expect(castersChangedAt()).toBe(first)
  wall.position.x += 1
  const before = performance.now()
  frame()
  expect(castersChangedAt()).toBeGreaterThanOrEqual(before)
})
