// Before it marks what lights up, three's outline draws all the rest of the house, only to know what stands in front of it.
// That is read nowhere but under the outlined meshes themselves (OutlineNode's prepareMask), so what does not lie over them
// on screen changes no picture, and is left out of that one drawing: with an object selected it was one of the dearest parts
// of every picture. What three itself would not trust the bound of is drawn as ever. For the render data it makes, an outline
// that is drawn ahead (outlineAhead.ts) still draws all.
// v57: nor can what lies wholly on the far side of them stand in front, though it lies under them on screen: all that is
// below a roof, seen from above it. That was 1,026 of the 1,056 things drawn for the roof of the 40-room house.
import { Box3, Frustum, Matrix4, Sphere, Vector2, Vector3, type BufferGeometry, type Camera, type InstancedBufferGeometry, type Material, type Mesh, type Object3D } from 'three'
import type OutlineNode from 'three/examples/jsm/tsl/display/OutlineNode.js'
import type { NodeFrame, NodeMaterial, OrthographicCamera, PerspectiveCamera, Renderer } from 'three/webgpu'

/** pixels round what is outlined that are drawn too */
const MARGIN = 4
/** metres past what is outlined that are drawn too: what touches it is as far from the eye, or a hair farther */
const PAST = 0.05

type DrawObject = NonNullable<Parameters<Renderer['setRenderObjectFunction']>[0]>
/** what an outline has besides three's own (outlineAhead.ts) */
export interface OutlineOver {
  selectedObjects: Object3D[]
  /** all of the house is drawn with the next picture, for its render data */
  whole: boolean
}

const world = new Sphere()
const seen = new Sphere()
const crop = new Matrix4()
const size = new Vector2()
const PLANES = [0, 1, 2, 3]
const NEAR = 5

/** Whether three knows from its bound where this mesh is drawn: not when it moves its corners, nor one that is never culled. */
function bounded(object: Object3D, material: Material | Material[]): boolean {
  const mesh = object as Mesh<BufferGeometry & Partial<InstancedBufferGeometry>>
  if (!mesh.isMesh || !mesh.frustumCulled || mesh.geometry.isInstancedBufferGeometry) return false
  return !([material].flat() as (NodeMaterial | null)[]).some((one) => one?.positionNode)
}

/** The bound three culls it with (Frustum.intersectsObject): of many copies all of them, not the one shape's. */
function boundOf(object: Object3D, target: Sphere): Sphere {
  const mesh = object as Mesh & { boundingSphere?: Sphere | null; computeBoundingSphere?: () => void }
  if (mesh.boundingSphere !== undefined) {
    if (mesh.boundingSphere === null) mesh.computeBoundingSphere!()
    return target.copy(mesh.boundingSphere!).applyMatrix4(mesh.matrixWorld)
  }
  if (mesh.geometry.boundingSphere === null) mesh.geometry.computeBoundingSphere()
  return target.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld)
}

/**
 * The part of the camera's view, `width` by `height` pixels, that these objects and all in them lie in; 'all' when it is
 * the whole view or no one can say, 'none' when they are out of it.
 */
export function viewOver(objects: readonly Object3D[], camera: Camera, width: number, height: number): Frustum | 'all' | 'none' {
  const { isPerspectiveCamera: perspective, near } = camera as PerspectiveCamera
  if (!perspective && !(camera as OrthographicCamera).isOrthographicCamera) return 'all'
  const e = camera.projectionMatrix.elements
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
  let known = true
  const take = (object: Object3D) => {
    const mesh = object as Mesh
    if (!known || (!mesh.isMesh && !('isSprite' in object))) return
    if (!bounded(mesh, mesh.material)) return void (known = false)
    const { center, radius } = seen.copy(boundOf(mesh, world)).applyMatrix4(camera.matrixWorldInverse)
    if (radius < 0) return
    if (!Number.isFinite(center.x + center.y + center.z + radius)) return void (known = false)
    const ends = (across: number, scale: number, shift: number, moved: number): [number, number] => {
      if (!perspective) return [scale * (across - radius) + moved, scale * (across + radius) + moved]
      // Where the two lines from the eye that just touch it meet the picture.
      const far = -center.z
      const touch = radius * Math.sqrt(across * across + far * far - radius * radius)
      return [-1, 1].map((side) => (scale * (across * far + side * touch)) / (far * far - radius * radius) - shift) as [number, number]
    }
    if (perspective && -center.z + radius < near) return
    if (perspective && -center.z - radius <= near) return void (known = false)
    const [left, right] = ends(center.x, e[0], e[8], e[12])
    const [low, high] = ends(center.y, e[5], e[9], e[13])
    ;[x0, x1, y0, y1] = [Math.min(x0, left), Math.max(x1, right), Math.min(y0, low), Math.max(y1, high)]
  }
  for (const object of objects) object.traverse(take)
  if (!known) return 'all'
  const [mx, my] = [(2 * MARGIN) / width, (2 * MARGIN) / height]
  ;[x0, x1, y0, y1] = [Math.max(-1, x0 - mx), Math.min(1, x1 + mx), Math.max(-1, y0 - my), Math.min(1, y1 + my)]
  if (x0 >= x1 || y0 >= y1) return 'none'
  if (x0 === -1 && x1 === 1 && y0 === -1 && y1 === 1) return 'all'
  const [w, h] = [x1 - x0, y1 - y0]
  crop.set(2 / w, 0, 0, -(x0 + x1) / w, 0, 2 / h, 0, -(y0 + y1) / h, 0, 0, 1, 0, 0, 0, 0, 1)
  return new Frustum().setFromProjectionMatrix(crop.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth)
}

/** Whether something of this object may lie in that part of the view. */
export function mayLieIn(view: Frustum | 'all' | 'none', object: Object3D, material: Material | Material[]): boolean {
  if (view === 'all' || !bounded(object, material)) return true
  if (view === 'none') return false
  const { center, radius } = boundOf(object, world)
  if (view.planes[NEAR].distanceToPoint(center) < radius) return true
  return !PLANES.some((i) => view.planes[i].distanceToPoint(center) < -radius)
}

/** The sides of what is outlined that the whole line of sight to any point of it stays within: nothing past them is met on the way. */
export interface Sides {
  min: Vector3
  max: Vector3
}

const place = new Box3()
const eye = new Vector3()

/** Where the mesh may be drawn, along the world's axes. */
function boxOf(object: Object3D, target: Box3): Box3 {
  const mesh = object as Mesh & { isInstancedMesh?: boolean }
  if (mesh.isInstancedMesh) return boundOf(mesh, world).getBoundingBox(target)
  if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox()
  return target.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld)
}

/** Those sides, as the camera stands: of a box over all of these objects, the ones the camera is on the inner side of. */
export function sidesOf(objects: readonly Object3D[], camera: Camera): Sides | null {
  const { isPerspectiveCamera: perspective } = camera as PerspectiveCamera
  if (!perspective && !(camera as OrthographicCamera).isOrthographicCamera) return null
  const all = new Box3()
  let known = true
  for (const object of objects)
    object.traverse((part) => {
      const mesh = part as Mesh
      if (!known || (!mesh.isMesh && !('isSprite' in part))) return
      if (!bounded(mesh, mesh.material)) known = false
      else all.union(boxOf(mesh, place))
    })
  if (!known || all.isEmpty() || !Number.isFinite(all.min.length() + all.max.length())) return null
  // Without perspective the eye is as far as can be, against the way the camera looks.
  const e = camera.matrixWorld.elements
  if (perspective) eye.setFromMatrixPosition(camera.matrixWorld)
  else eye.set(e[8], e[9], e[10]).multiplyScalar(Number.MAX_VALUE)
  for (const axis of ['x', 'y', 'z'] as const) {
    all.min[axis] = perspective ? (eye[axis] >= all.min[axis] ? all.min[axis] - PAST : -Infinity) : eye[axis] >= 0 ? all.min[axis] - PAST : -Infinity
    all.max[axis] = perspective ? (eye[axis] <= all.max[axis] ? all.max[axis] + PAST : Infinity) : eye[axis] <= 0 ? all.max[axis] + PAST : Infinity
  }
  return all
}

/** Whether something of this object may stand between the eye and what is outlined. */
export function mayStandBefore(sides: Sides | null, object: Object3D, material: Material | Material[]): boolean {
  if (sides === null || !bounded(object, material)) return true
  const { min, max } = boxOf(object, place)
  return !(max.x < sides.min.x || max.y < sides.min.y || max.z < sides.min.z || min.x > sides.max.x || min.y > sides.max.y || min.z > sides.max.z)
}

/** Three's outline, which from now on draws only what may lie over what it outlines, but for a picture it is told to draw all. */
export function overOnly(node: OutlineNode): OutlineNode & OutlineOver {
  const outline = Object.assign(node, { whole: false })
  const update = node.updateBefore
  node.updateBefore = function (frame: NodeFrame) {
    const renderer = frame.renderer as Renderer
    if (outline.whole || outline.selectedObjects.length === 0) return update.call(this, frame)
    const set = renderer.setRenderObjectFunction
    // The first it asks to be drawn its own way is the rest of the house; the second, what it outlines.
    let first = true
    renderer.setRenderObjectFunction = function (draw) {
      if (!draw || !first) return set.call(this, draw)
      first = false
      let view: ReturnType<typeof viewOver> | null = null
      let sides: Sides | null = null
      const over: DrawObject = (object, scene, camera, geometry, material, ...more) => {
        // Asked with the first mesh, when three has every matrix of this picture.
        if (view === null) {
          renderer.getDrawingBufferSize(size)
          view = viewOver(outline.selectedObjects, camera, size.x, size.y)
          sides = sidesOf(outline.selectedObjects, camera)
        }
        if (mayLieIn(view, object, material) && mayStandBefore(sides, object, material)) draw(object, scene, camera, geometry, material, ...more)
      }
      set.call(this, over)
    }
    try {
      return update.call(this, frame)
    } finally {
      renderer.setRenderObjectFunction = set
    }
  }
  return outline
}
