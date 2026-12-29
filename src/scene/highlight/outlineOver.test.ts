// Every rule here is held against the whole drawing: whatever has a corner over the outlined object on screen must be drawn.
import { BoxGeometry, Camera, Frustum, InstancedBufferGeometry, InstancedMesh, LineSegments, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, Raycaster, Scene, Sprite, Vector3, WebGPUCoordinateSystem, type Object3D } from 'three'
import type OutlineNode from 'three/examples/jsm/tsl/display/OutlineNode.js'
import { describe, expect, it } from 'vitest'
import { mayLieIn, mayStandBefore, overOnly, sidesOf, viewOver } from './outlineOver'

const paint = new MeshBasicMaterial()
const [W, H] = [1280, 720]
/** the same numbers every time */
function dice(seed: number) {
  return (from: number, to: number) => {
    seed = (seed * 16807) % 2147483647
    return from + ((to - from) * seed) / 2147483647
  }
}
const box = (at: [number, number, number], size: [number, number, number] = [1, 1, 1]) => {
  const made = new Mesh(new BoxGeometry(...size), paint)
  made.position.set(...at)
  made.updateMatrixWorld()
  return made
}
function looking(camera: PerspectiveCamera | OrthographicCamera, from: [number, number, number], to: [number, number, number] = [0, 0, 0]) {
  // As the renderer has it: its depth runs from 0 to 1.
  camera.coordinateSystem = WebGPUCoordinateSystem
  camera.position.set(...from)
  camera.lookAt(...to)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}
const eye = (from: [number, number, number], to?: [number, number, number]) => looking(new PerspectiveCamera(50, W / H, 0.1, 200), from, to)

/** Where the points of a mesh, its faces' middles too, come out in the picture, in pixels; those before the eye alone. */
function pixels(mesh: Mesh, camera: Camera): [number, number][] {
  const position = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.getIndex()!
  const places = mesh instanceof InstancedMesh ? Array.from({ length: mesh.count }, (_, i) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return m }) : [new Matrix4()]
  const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  const out: [number, number][] = []
  for (const place of places)
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index.getX(i + k)))
      for (let u = 0; u <= 4; u++)
        for (let v = 0; u + v <= 4; v++) {
          const p = new Vector3().addScaledVector(a, u / 4).addScaledVector(b, v / 4).addScaledVector(c, (4 - u - v) / 4).applyMatrix4(place).applyMatrix4(mesh.matrixWorld)
          if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -0.1 && !(camera instanceof OrthographicCamera)) continue
          p.applyMatrix4(view)
          if (Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) out.push([((p.x + 1) / 2) * W, ((p.y + 1) / 2) * H])
        }
    }
  return out
}

/** Every one of the others that has a point in a pixel's reach of a point of the outlined ones is drawn; how many are left out. */
function check(outlined: Mesh[], others: Mesh[], camera: Camera): number {
  const view = viewOver(outlined, camera, W, H)
  const under = outlined.flatMap((mesh) => pixels(mesh, camera))
  let left = 0
  others.forEach((mesh, i) => {
    if (mayLieIn(view, mesh, mesh.material)) return
    left++
    const over = pixels(mesh, camera).some(([x, y]) => under.some(([p, q]) => Math.hypot(x - p, y - q) <= 1.5))
    expect(over, `${i} at ${mesh.position.toArray().map((v) => v.toFixed(1)).join()}`).toBe(false)
  })
  return left
}

function many(roll: ReturnType<typeof dice>, count: number): Mesh[] {
  return Array.from({ length: count }, (_, i) => {
    const size: [number, number, number] = [roll(0.05, 3), roll(0.05, 3), roll(0.05, 3)]
    const at: [number, number, number] = [roll(-15, 15), roll(-6, 6), roll(-15, 15)]
    if (i % 5 === 0) {
      const copies = new InstancedMesh(new BoxGeometry(...size), paint, 3)
      for (let k = 0; k < 3; k++) copies.setMatrixAt(k, new Matrix4().makeRotationY(k).setPosition(k * roll(-4, 4), k, 0))
      copies.position.set(...at)
      copies.updateMatrixWorld()
      return copies
    }
    const made = box(at, size)
    made.rotation.set(roll(0, 6), roll(0, 6), roll(0, 6))
    // Every fourth mirrored, some stretched.
    made.scale.set(i % 4 === 0 ? -1 : roll(0.5, 2), 1, roll(0.5, 2))
    made.updateMatrixWorld()
    return made
  })
}

describe('what may lie over an outlined object', () => {
  it.each([1, 2, 3, 4, 5, 6])('is all drawn, turned, mirrored and in copies, seen from anywhere (%i)', (seed) => {
    const roll = dice(seed * 7919)
    let left = 0
    for (let i = 0; i < 6; i++) {
      const [outlined, others] = [many(roll, 6).slice(i % 5, (i % 5) + 2), many(roll, 60)]
      const from: [number, number, number] = [roll(-18, 18), roll(-3, 12), roll(-18, 18)]
      left += check(outlined, others, eye(from))
      // Plan and Elevation look without perspective.
      left += check(outlined, others, looking(new OrthographicCamera(-16, 16, 9, -9, 0.1, 100), from))
      // A picture drawn as a piece of a larger one, its middle off the camera's own.
      const shifted = eye(from)
      shifted.setViewOffset(W * 2, H * 2, W * 0.7, H * 0.2, W, H)
      left += check(outlined, others, shifted)
    }
    expect(left).toBeGreaterThan(200)
  })

  it('is drawn with a few pixels to spare, and what lies farther off is not', () => {
    const camera = looking(new OrthographicCamera(-W / 200, W / 200, H / 200, -H / 200, 0.1, 100), [0, 0, 10])
    // A hundred pixels a metre: the bound of a box of 1 m reaches 0.866 m.
    const view = viewOver([box([0, 0, 0])], camera, W, H)
    const drawn = (gap: number) => mayLieIn(view, box([2 * 0.8661 + gap, 0, 3]), paint)
    expect([drawn(0.03), drawn(0.06)]).toEqual([true, false])
  })

  it('is everything when the camera stands in the object, or its bound reaches behind the camera', () => {
    expect(viewOver([box([0, 0, 0], [4, 4, 4])], eye([1, 0, 1]), W, H)).toBe('all')
    expect(viewOver([box([0, 0, 0], [8, 0.1, 8])], eye([0, 2, 1]), W, H)).toBe('all')
    expect(viewOver([box([0, 0, 0]), box([0, 0, 10], [4, 4, 4])], eye([0, 0, 9]), W, H)).toBe('all')
  })

  it('is everything when the object fills the picture, and nothing when it is out of it', () => {
    expect(viewOver([box([0, 0, 0], [30, 30, 0.1])], eye([0, 0, 22]), W, H)).toBe('all')
    expect(viewOver([box([0, 0, 40])], eye([0, 0, 9]), W, H)).toBe('none')
    expect(viewOver([box([500, 0, 0])], eye([0, 0, 9]), W, H)).toBe('none')
    expect(mayLieIn('none', box([0, 0, 0]), paint)).toBe(false)
  })

  it('takes a mesh whose bound reaches behind the camera, wherever it is', () => {
    const view = viewOver([box([0, 0, 0])], eye([0, 0, 9]), W, H)
    expect(view).toBeInstanceOf(Frustum)
    expect(mayLieIn(view, box([6, 0, 8], [1, 1, 1]), paint)).toBe(false)
    expect(mayLieIn(view, box([6, 0, 8], [12, 1, 12]), paint)).toBe(true)
  })

  it('takes everything three does not cull by a bound, and is everything for an outlined one of these', () => {
    const camera = eye([0, 0, 9])
    const away: [number, number, number] = [4, 0, 0]
    const everywhere = box(away)
    everywhere.frustumCulled = false
    const lines = new LineSegments(new BoxGeometry(), paint)
    const sprite = new Sprite()
    const fat = new Mesh(new InstancedBufferGeometry().copy(new BoxGeometry() as never), paint)
    for (const one of [lines, sprite, fat]) one.position.set(...away)
    const moving = Object.assign(new MeshBasicMaterial(), { positionNode: {} })
    const moved = new Mesh(new BoxGeometry(), moving)
    moved.position.set(...away)
    const odd: [Object3D, MeshBasicMaterial][] = [[everywhere, paint], [lines, paint], [sprite, paint], [fat, paint], [moved, moving]]
    const view = viewOver([box([0, 0, 0])], camera, W, H)
    expect(mayLieIn(view, box(away), paint)).toBe(false)
    for (const [one, material] of odd) {
      one.updateMatrixWorld()
      expect(mayLieIn(view, one, material), one.type).toBe(true)
      expect(mayLieIn('none', one, material), one.type).toBe(true)
    }
    for (const one of [everywhere, sprite, fat, moved]) expect(viewOver([one], camera, W, H), one.type).toBe('all')
  })

  it('goes by the bound of all the copies, not by that of the one shape', () => {
    const copies = new InstancedMesh(new BoxGeometry(), paint, 2)
    copies.setMatrixAt(0, new Matrix4().setPosition(20, 0, 0))
    copies.setMatrixAt(1, new Matrix4().setPosition(0, 0, 2))
    copies.updateMatrixWorld()
    expect(mayLieIn(viewOver([box([0, 0, 0])], eye([0, 0, 9]), W, H), copies, paint)).toBe(true)
    // Outlined, all of them count too.
    expect(mayLieIn(viewOver([copies], eye([0, 0, 40]), W, H), box([20, 0, 3]), paint)).toBe(true)
  })

  it('takes a mesh whose place is no number, which a wrong bound must not hide', () => {
    const lost = box([NaN, 0, 0])
    expect(mayLieIn(viewOver([box([0, 0, 0])], eye([0, 0, 9]), W, H), lost, paint)).toBe(true)
    expect(viewOver([lost], eye([0, 0, 9]), W, H)).toBe('all')
  })
})

/** The points of a mesh in the world: its corners, and some within each face. */
function surface(mesh: Mesh): Vector3[] {
  const position = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.getIndex()!
  const out: Vector3[] = []
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index.getX(i + k)).applyMatrix4(mesh.matrixWorld))
    for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.4, 0.3, 0.3], [0.1, 0.8, 0.1]]) out.push(new Vector3().addScaledVector(corners[0], a).addScaledVector(corners[1], b).addScaledVector(corners[2], c))
  }
  return out
}

// v57
describe('what may stand before an outlined object', () => {
  it.each([1, 2, 3, 4, 5, 6])('is all drawn: no line of sight to it meets one that was left out (%i)', (seed) => {
    const roll = dice(seed * 104729)
    let left = 0
    for (let i = 0; i < 6; i++) {
      const outlined = many(roll, 6).slice((i % 4) + 1, (i % 4) + 3)
      const others = many(roll, 40)
      const from: [number, number, number] = [roll(-18, 18), roll(-3, 12), roll(-18, 18)]
      for (const camera of [eye(from), looking(new OrthographicCamera(-16, 16, 9, -9, 0.1, 100), from), looking(new OrthographicCamera(-16, 16, 9, -9, 0.1, 100), [0, 0, 20])]) {
        const sides = sidesOf(outlined, camera)
        const out = others.filter((mesh) => !mayStandBefore(sides, mesh, mesh.material))
        left += out.length
        const ray = new Raycaster()
        const back = camera.getWorldDirection(new Vector3()).negate()
        for (const point of outlined.flatMap(surface)) {
          // From the point towards the eye.
          if (camera instanceof PerspectiveCamera) ray.set(point, camera.position.clone().sub(point).normalize())
          else ray.set(point, back)
          ray.far = camera instanceof PerspectiveCamera ? camera.position.distanceTo(point) : Infinity
          expect(ray.intersectObjects(out, false)).toEqual([])
        }
      }
    }
    expect(left).toBeGreaterThan(200)
  })

  it('is what is over a roof, not what is under it, seen from above; and the other way about from below', () => {
    const [roof, over, under] = [box([0, 6, 0], [10, 1, 10]), box([0, 8, 0]), box([0, 4, 0])]
    const drawn = (from: [number, number, number]) => [over, under].map((mesh) => mayStandBefore(sidesOf([roof], eye(from)), mesh, paint))
    expect(drawn([9, 14, 9])).toEqual([true, false])
    expect(drawn([9, 1, 9])).toEqual([false, true])
    // Level with it, either may.
    expect(drawn([20, 6, 0])).toEqual([false, false])
    expect(mayStandBefore(sidesOf([roof], eye([20, 6, 0])), box([8, 6, 0]), paint)).toBe(true)
  })

  it('is what touches it too, and a hair past it', () => {
    const drawn = (gap: number) => mayStandBefore(sidesOf([box([0, 0, 0])], eye([0, 9, 3])), box([0, -1 - gap, 0]), paint)
    expect([drawn(0), drawn(0.04), drawn(0.06)]).toEqual([true, true, false])
  })

  it('is everything where a bound cannot be trusted', () => {
    const camera = eye([0, 9, 3])
    const under: [number, number, number] = [0, -5, 0]
    const everywhere = box([0, 0, 0])
    everywhere.frustumCulled = false
    const lines = new LineSegments(new BoxGeometry(), paint)
    lines.position.set(...under)
    lines.updateMatrixWorld()
    const sides = sidesOf([box([0, 0, 0])], camera)
    expect([mayStandBefore(sides, box(under), paint), mayStandBefore(sides, lines, paint), mayStandBefore(sides, box([NaN, 0, 0]), paint)]).toEqual([false, true, true])
    for (const [chosen, by] of [[everywhere, camera], [box([NaN, 0, 0]), camera], [box([0, 0, 0]), new Camera()]] as const) expect(mayStandBefore(sidesOf([chosen], by), box(under), paint)).toBe(true)
  })
})

describe("three's outline, drawing only what may lie over what it outlines", () => {
  /** a stand-in for the node: it asks for the rest of the house, then for what it outlines, as three's does */
  function made() {
    const [chosen, before, beside] = [box([0, 0, 0]), box([0, 0, 3]), box([5, 0, 0])]
    const camera = eye([0, 0, 9])
    const scene = new Scene()
    const drawn: Mesh[][] = []
    let ask: ((object: Mesh, ...more: unknown[]) => void) | null = null
    const renderer = {
      setRenderObjectFunction(draw: typeof ask) {
        ask = draw
      },
      getDrawingBufferSize: (target: { set: (x: number, y: number) => unknown }) => target.set(W, H),
    }
    const pass = (keep: (mesh: Mesh) => boolean) => {
      const list: Mesh[] = []
      drawn.push(list)
      renderer.setRenderObjectFunction((mesh) => void (keep(mesh) && list.push(mesh)))
      for (const mesh of [chosen, before, beside]) ask!(mesh, scene, camera, mesh.geometry, mesh.material, null, null, null)
    }
    const node = {
      selectedObjects: [chosen] as Object3D[],
      updateBefore(frame: { renderer: typeof renderer }) {
        // Three puts the renderer's own way back first.
        frame.renderer.setRenderObjectFunction(null)
        if (failing) throw new Error('lost')
        pass((mesh) => mesh !== chosen)
        pass((mesh) => mesh === chosen)
      },
    }
    let failing = false
    const outline = overOnly(node as unknown as OutlineNode)
    const draw = () => {
      drawn.length = 0
      outline.updateBefore({ renderer } as never)
      return drawn
    }
    return { chosen, before, beside, outline, renderer, draw, fail: () => (failing = true) }
  }

  it('leaves out of its depth what lies beside, and outlines the whole object', () => {
    const { chosen, before, draw } = made()
    expect(draw()).toEqual([[before], [chosen]])
    expect(draw()).toEqual([[before], [chosen]])
  })

  it('and what lies past it', () => {
    const { chosen, before, beside, draw } = made()
    beside.position.set(0, 0, -3)
    beside.updateMatrixWorld()
    expect(draw()).toEqual([[before], [chosen]])
  })

  it('draws all when it is told to', () => {
    const { chosen, before, beside, outline, draw } = made()
    outline.whole = true
    expect(draw()).toEqual([[before, beside], [chosen]])
    outline.whole = false
    expect(draw()).toEqual([[before], [chosen]])
  })

  it('goes by where things stand in this very picture', () => {
    const { chosen, before, beside, draw } = made()
    draw()
    beside.position.x = 0.5
    beside.updateMatrixWorld()
    expect(draw()).toEqual([[before, beside], [chosen]])
  })

  it('leaves the renderer as it was, also when the picture fails', () => {
    const { renderer, draw, fail } = made()
    const was = renderer.setRenderObjectFunction
    draw()
    expect(renderer.setRenderObjectFunction).toBe(was)
    fail()
    expect(draw).toThrow('lost')
    expect(renderer.setRenderObjectFunction).toBe(was)
  })
})
