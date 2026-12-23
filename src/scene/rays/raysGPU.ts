// v51 (SPEC v51 rule 12): sunlit air inside the house, for the New look in WebGPU. A march along each pixel's line of
// sight at a quarter of the picture's size adds up the metres of it that are in the sun and in a room with a roof, a
// floor or a pane over it. The sun's own shadow map says what is in the sun; a map drawn from straight above, `Cover`,
// says what is indoors. three's GodraysNode is not used: it lights the air outdoors too, which paints the lawn and the
// sky behind a window with the sun's colour.
import {
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  LessEqualCompare,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  RenderTarget,
  RGFormat,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
  type Texture,
} from 'three'
import { float, Fn, getViewPosition, If, interleavedGradientNoise, int, Loop, max, min, positionWorld, rtt, screenCoordinate, screenUV, texture, textureSize, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node, type TextureNode, type WebGPURenderer } from 'three/webgpu'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { houseView } from '../../core/view'
import { houseBounds } from '../sky/sunLight'
import { covers, roomFloors, SUNLIT } from './sunlit'

type Float = Node<'float'>
type Vec2 = Node<'vec2'>
type Vec3 = Node<'vec3'>

/** texels across a map from above, whatever the house's size */
const COVER_SIZE = 1024
/** air this near under the topmost thing is taken as outdoors, metres: a map's texel is only so fine */
const UNDER = 0.03
/** places looked at along each line of sight, and the share of the picture's width and height the march is worked out at */
const STEPS = 32
const SCALE = 0.25

function mapFromAbove(name: string, format: typeof RedFormat | typeof RGFormat): RenderTarget {
  const target = new RenderTarget(COVER_SIZE, COVER_SIZE, { format, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter })
  target.texture.name = name
  return target
}

/**
 * Which air is indoors, drawn from straight above, in metres over the house's lowest point: how high its topmost thing
 * stands at each spot of the plan (panes of glass included), and the floor of the lowest room there, 1 m up so that 0
 * is no room. Nothing under a porch's roof or an eave: no room is there.
 */
class Cover {
  readonly target = mapFromAbove('Cover', RGFormat)
  readonly low = new Vector3()
  readonly high = new Vector3()
  private readonly floors = mapFromAbove('Rooms', RedFormat)
  private readonly camera = new OrthographicCamera()
  private readonly foot = uniform(0)
  private readonly houseMaterial = new MeshBasicNodeMaterial({ side: DoubleSide })
  private readonly roomMaterial = new MeshBasicNodeMaterial({ side: DoubleSide, depthTest: false })

  constructor() {
    const height = positionWorld.y.sub(this.foot)
    this.roomMaterial.colorNode = vec3(height.add(1), 0, 0)
    this.houseMaterial.colorNode = vec3(height, texture(this.floors.texture, screenUV).r, 0)
    // x to the right and z down the map, so a spot's place in it is its share of the box.
    this.camera.up.set(0, 0, -1)
  }

  /** Draws both; false when there is nothing to be indoors of. */
  draw(gl: WebGPURenderer, house: Object3D, doc: HouseDoc): boolean {
    const box = houseBounds(house)
    const rooms = roomFloors(doc)
    if (box.isEmpty() || !rooms) return false
    this.low.copy(box.min)
    this.high.copy(box.max)
    this.foot.value = box.min.y
    const [x, z] = [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2]
    const [w, d] = [box.max.x - box.min.x, box.max.z - box.min.z]
    this.camera.position.set(x, box.max.y + 1, z)
    this.camera.lookAt(x, 0, z)
    Object.assign(this.camera, { left: -w / 2, right: w / 2, top: d / 2, bottom: -d / 2, near: 0, far: box.max.y - box.min.y + 2 })
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    const was = { target: gl.getRenderTarget(), draw: gl.getRenderObjectFunction(), clear: gl.getClearColor(new Color() as never), alpha: gl.getClearAlpha() }
    try {
      gl.setClearColor(0x000000, 0)
      gl.setRenderTarget(this.floors)
      const mesh = new Mesh(rooms, this.roomMaterial)
      mesh.frustumCulled = false
      gl.render(mesh as never, this.camera)
      gl.setRenderTarget(this.target)
      gl.setRenderObjectFunction(((object: Object3D, scene: never, camera: never, geometry: never, _: never, group: never, lights: never, clipping: never) => {
        if (covers(object)) gl.renderObject(object as never, scene, camera, geometry, this.houseMaterial as never, group, lights, clipping)
      }) as never)
      gl.render(house as never, this.camera)
    } finally {
      gl.setRenderObjectFunction(was.draw as never)
      gl.setRenderTarget(was.target)
      gl.setClearColor(was.clear as never, was.alpha)
      rooms.dispose()
    }
    return true
  }

  dispose(): void {
    this.target.dispose()
    this.floors.dispose()
    this.houseMaterial.dispose()
    this.roomMaterial.dispose()
  }
}

/** A stand-in until the sun has drawn its first shadow map. */
function noShadow(): DepthTexture {
  const map = new DepthTexture(1, 1)
  map.compareFunction = LessEqualCompare
  return map
}

export interface SunRays {
  /** the light the air adds, linear */
  node: Vec3
  /** Before each picture, with rayStrength: at 0 nothing of the rays is worked out. */
  update: (gl: WebGPURenderer, strength: number) => void
  dispose: () => void
}

/** The rays for a scene pass with this depth; dispose them with the pipeline that draws them. */
export function sunRays(depth: TextureNode, camera: PerspectiveCamera): SunRays {
  const cover = new Cover()
  /**
   * SUNLIT.changes as the cover was last drawn for; anew each time the rays begin, as a pane of glass alone changes no
   * shadow. The count rises while a picture is drawn, so the cover follows in the next one, which always comes (rest.ts).
   */
  let drawnFor = -1
  let anyRoom = false
  // One each: three makes one binding of two nodes that hold the same texture as the shader is built, and keeps it so.
  const [noMap, noStreetMap] = [noShadow(), noShadow()]
  const shadow = texture(noMap as Texture)
  const streetShadow = texture(noStreetMap as Texture)
  // Read as the rays are drawn, once this picture's shadow is: earlier in the frame it may still be the last one's.
  const toShadow = uniform(new Matrix4()).onRenderUpdate(() => SUNLIT.sun?.shadow.matrix)
  const toStreetShadow = uniform(new Matrix4()).onRenderUpdate(() => SUNLIT.street?.shadow.matrix)
  const toWorld = uniform(camera.matrixWorld)
  const unproject = uniform(camera.projectionMatrixInverse)
  const low = uniform(new Vector3())
  const high = uniform(new Vector3())
  const toSun = uniform(new Vector3(0, 1, 0))
  const light = uniform(new Vector3())
  const roof = texture(cover.target.texture)

  /** Metres of sunlit indoor air towards the pixel, weighted by how squarely it looks at the sun; and its distance. */
  const amount = Fn(() => {
    const stored = depth.sample(uv()).r
    const seen = getViewPosition(uv(), stored, unproject).toConst()
    const target = toWorld.mul(vec4(seen, 1)).xyz
    const eye = toWorld.mul(vec4(0, 0, 0, 1)).xyz.toConst()
    const way = target.sub(eye).toConst()
    const length = way.length().toConst()
    const dir = way.div(length).toConst()
    // Only the part inside the house's box is marched.
    const a = low.sub(eye).div(dir).toConst()
    const b = high.sub(eye).div(dir).toConst()
    const near = min(a, b).toConst()
    const far = max(a, b).toConst()
    const from = max(near.x, near.y, near.z, 0).toConst()
    const to = min(far.x, far.y, far.z, length).toConst()
    const stride = to.sub(from).max(0).div(STEPS).toConst()
    const start = interleavedGradientNoise(screenCoordinate).toConst()
    const lit = float(0).toVar()
    Loop(STEPS, ({ i }) => {
      const at = eye.add(dir.mul(from.add(float(i as unknown as Float).add(start).mul(stride)))).toConst()
      const spot = toShadow.mul(vec4(at, 1)).toConst()
      const streetSpot = toStreetShadow.mul(vec4(at, 1)).toConst()
      // Past the far end of the street's map nothing stands: there the empty map would say shade.
      const sunny = min(shadow.sample(vec2(spot.x, spot.y.oneMinus())).compare(spot.z).r, streetShadow.sample(vec2(streetSpot.x, streetSpot.y.oneMinus())).compare(streetSpot.z.min(1)).r)
      const inside = at.sub(low).toConst()
      const share = inside.div(high.sub(low)).toConst()
      const over = roof.sample(vec2(share.x, share.z)).rg.toConst()
      const indoors = over.x.sub(inside.y).greaterThan(UNDER).and(over.y.greaterThan(0)).and(inside.y.add(1).greaterThanEqual(over.y))
      lit.addAssign(indoors.select(sunny as unknown as Float, float(0)))
    })
    // Air scatters forward: a beam is brightest looking towards the sun (Henyey-Greenstein, g 0.5, 1 looking across it).
    const across = float(1.25).sub(dir.dot(toSun))
    const forward = float(1.3975).div(across.mul(across.sqrt()))
    return vec2(lit.mul(stride).mul(forward), seen.z)
  })() as Vec2

  const small = rtt(amount, null, null, { resolutionScale: SCALE, format: RGFormat, depthBuffer: false })

  /** The small picture brought to full size: a 4 x 4 mean, leaving out what lies at another distance. */
  const full = Fn(() => {
    const at = uv()
    const away = getViewPosition(at, depth.sample(at).r, unproject).z.toConst()
    const size = vec2(textureSize(small, int(0)) as unknown as Node<'ivec2'>).toConst()
    const corner = at.mul(size).sub(0.5).floor().toConst()
    const along = at.mul(size).sub(0.5).sub(corner).toConst()
    const sum = float(0).toVar()
    const weights = float(0).toVar()
    Loop({ start: -1, end: 2, type: 'int', condition: '<=' }, { start: -1, end: 2, type: 'int', condition: '<=' }, ({ i, j }) => {
      const step = vec2(float(i as unknown as Float), float(j as unknown as Float))
      const tap = small.sample(corner.add(step).add(0.5).div(size)).rg.toConst()
      const off = step.sub(along).abs().toConst()
      const near = max(float(2).sub(off.x), 0).mul(max(float(2).sub(off.y), 0))
      const weight = near.add(0.001).div(tap.y.sub(away).abs().div(away.abs()).mul(20).add(0.2)).toConst()
      sum.addAssign(tap.x.mul(weight))
      weights.addAssign(weight)
    })
    return sum.div(weights)
  })() as Float

  const on = uniform(0)
  const node = Fn(() => {
    const added = vec3(0).toVar()
    If(on.greaterThan(0), () => {
      added.assign(light.mul(full))
    })
    return added
  })() as Vec3

  return {
    node,
    update(gl, strength) {
      const { sun, street, changes } = SUNLIT
      const house = SUNLIT.house?.current
      // The first shadow maps come with the first picture; until then there is nothing to read.
      const map = sun?.shadow.map?.depthTexture
      const streetMap = street?.shadow.map?.depthTexture
      const wanted = strength > 0 && !!sun && !!house && !!map && !!streetMap
      if (!wanted) drawnFor = -1
      else if (drawnFor !== changes) {
        anyRoom = cover.draw(gl, house, houseView(useHouse.getState().doc))
        drawnFor = changes
      }
      const shown = wanted && anyRoom
      on.value = shown ? 1 : 0
      small.autoUpdate = shown
      shadow.value = (map ?? noMap) as Texture
      streetShadow.value = (streetMap ?? noStreetMap) as Texture
      if (!shown) return
      low.value.copy(cover.low)
      high.value.copy(cover.high)
      toSun.value.copy(sun.position).sub(sun.target.position).normalize()
      light.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * strength)
    },
    dispose() {
      cover.dispose()
      noMap.dispose()
      noStreetMap.dispose()
      small.dispose()
    },
  }
}
