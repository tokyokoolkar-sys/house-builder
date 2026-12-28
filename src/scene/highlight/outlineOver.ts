// Before it marks what lights up, three's outline draws all the rest of the house, only to know what stands in front of it.
// That is read nowhere but under the outlined meshes themselves (OutlineNode's prepareMask), so what does not lie over them
// on screen changes no picture, and is left out of that one drawing: with an object selected it was one of the dearest parts
// of every picture. What three itself would not trust the bound of is drawn as ever. For the render data it makes, an outline
// that is drawn ahead (outlineAhead.ts) still draws all.
import { Frustum, Matrix4, Sphere, Vector2, type BufferGeometry, type Camera, type InstancedBufferGeometry, type Material, type Mesh, type Object3D } from 'three'
import type OutlineNode from 'three/examples/jsm/tsl/display/OutlineNode.js'
import type { NodeFrame, NodeMaterial, OrthographicCamera, PerspectiveCamera, Renderer } from 'three/webgpu'

/** pixels round what is outlined that are drawn too */
const MARGIN = 4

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
      const over: DrawObject = (object, scene, camera, geometry, material, ...more) => {
        // Asked with the first mesh, when three has every matrix of this picture.
        if (view === null) {
          renderer.getDrawingBufferSize(size)
          view = viewOver(outline.selectedObjects, camera, size.x, size.y)
        }
        if (mayLieIn(view, object, material)) draw(object, scene, camera, geometry, material, ...more)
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
