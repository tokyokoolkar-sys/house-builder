// v51 (SPEC v51 rule 12): sunlit air inside the house, for the New look in WebGPU. A march along each pixel's line of
// sight at a quarter of the picture's size adds up the metres of it that are in the sun and have a roof, a floor or a
// pane over them. The sun's own shadow map says what is in the sun; a map drawn from straight above, `cover`, says how
// high the topmost thing stands at each spot of the plan. three's GodraysNode is not used: it lights the air outdoors
// too, which paints the lawn and the sky behind a window with the sun's colour.
import {
  Color,
  DepthTexture,
  DoubleSide,
  FloatType,
  LessEqualCompare,
  Matrix4,
  NearestFilter,
  OrthographicCamera,
  RedFormat,
  RenderTarget,
  RGFormat,
  Vector3,
  type Box3,
  type Object3D,
  type PerspectiveCamera,
  type Texture,
} from 'three'
import { float, Fn, getViewPosition, If, interleavedGradientNoise, int, Loop, max, min, positionWorld, rtt, screenCoordinate, texture, textureSize, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { MeshBasicNodeMaterial, type Node, type TextureNode, type WebGPURenderer } from 'three/webgpu'
import { houseBounds } from '../sky/sunLight'
import { covers, SUNLIT } from './sunlit'

type Float = Node<'float'>
type Vec2 = Node<'vec2'>
type Vec3 = Node<'vec3'>

/** texels across the cover map, whatever the house's size */
const COVER_SIZE = 1024
/** air this near under the topmost thing is taken as outdoors, metres: a map's texel is only so fine */
const UNDER = 0.03
/** places looked at along each line of sight, and the share of the picture's width and height the march is worked out at */
const STEPS = 32
const SCALE = 0.25

/** How high over the house's lowest point its topmost thing stands at each spot of the plan, panes of glass included; 0 where nothing is. */
class Cover {
  readonly target = new RenderTarget(COVER_SIZE, COVER_SIZE, { format: RedFormat, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter })
  readonly low = new Vector3()
  readonly high = new Vector3()
  private readonly camera = new OrthographicCamera()
  private readonly material = new MeshBasicNodeMaterial({ side: DoubleSide })
  private readonly foot = uniform(0)

  constructor() {
    this.target.texture.name = 'Cover'
    this.material.colorNode = vec3(positionWorld.y.sub(this.foot))
    // x to the right and z down the map, so a spot's place in it is its share of the box.
    this.camera.up.set(0, 0, -1)
  }

  draw(gl: WebGPURenderer, house: Object3D, box: Box3): void {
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
    gl.setRenderTarget(this.target)
    gl.setClearColor(0x000000, 0)
    gl.setRenderObjectFunction(((object: Object3D, scene: never, camera: never, geometry: never, _: never, group: never, lights: never, clipping: never) => {
      if (covers(object)) gl.renderObject(object as never, scene, camera, geometry, this.material as never, group, lights, clipping)
    }) as never)
    gl.render(house as never, this.camera)
    gl.setRenderObjectFunction(was.draw as never)
    gl.setRenderTarget(was.target)
    gl.setClearColor(was.clear as never, was.alpha)
  }

  dispose(): void {
    this.target.dispose()
    this.material.dispose()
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
  /** SUNLIT.changes as the cover was last drawn for; anew each time the rays begin, as a pane of glass alone changes no shadow */
  let drawnFor = -1
  const dummy = noShadow()
  const shadow = texture(dummy as Texture)
  // Read as the rays are drawn, once this picture's shadow is: earlier in the frame it may still be the last one's.
  const toShadow = uniform(new Matrix4()).onRenderUpdate(() => SUNLIT.sun?.shadow.matrix)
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
      const sunny = shadow.sample(vec2(spot.x, spot.y.oneMinus())).compare(spot.z).r
      const inside = at.sub(low).toConst()
      const share = inside.div(high.sub(low)).toConst()
      const covered = roof.sample(vec2(share.x, share.z)).r.sub(inside.y).greaterThan(UNDER)
      lit.addAssign(covered.select(sunny as unknown as Float, float(0)))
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
      const { sun, changes } = SUNLIT
      const house = SUNLIT.house?.current
      // The sun's first shadow map comes with its first picture; until then there is nothing to read.
      const map = sun?.shadow.map?.depthTexture
      const shown = strength > 0 && !!sun && !!house && !!map
      on.value = shown ? 1 : 0
      small.autoUpdate = shown
      shadow.value = (map ?? dummy) as Texture
      if (!shown) {
        drawnFor = -1
        return
      }
      if (drawnFor !== changes) {
        cover.draw(gl, house, houseBounds(house))
        drawnFor = changes
      }
      low.value.copy(cover.low)
      high.value.copy(cover.high)
      toSun.value.copy(sun.position).sub(sun.target.position).normalize()
      light.value.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * strength)
    },
    dispose() {
      cover.dispose()
      dummy.dispose()
      small.dispose()
    },
  }
}
