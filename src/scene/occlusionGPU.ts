// v50: soft darkening where surfaces meet (ambient occlusion), for the New look in WebGPU. three's GTAO pass works it out
// at half size from the depth the scene was just drawn with, so nothing is drawn twice; a 5 x 5 mean at half size clears
// its noise, and the last step brings it to full size without bleeding over edges. three's own DenoiseNode is not used:
// it works out a normal at each of its 16 taps, some 150 depth reads for every pixel of the picture, against one here
// and 30 at half size. Effects.tsx uses N8AO for the same look in WebGL.
import { RGFormat, type PerspectiveCamera } from 'three'
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js'
import { float, Fn, int, Loop, perspectiveDepthToViewZ, reference, rtt, textureSize, uv, vec2 } from 'three/tsl'
import type { Node, TextureNode } from 'three/webgpu'
import { occlusionAt } from './occlusion'

type Vec2 = Node<'vec2'>

/** GTAO's depth samples: with 9 the foot of a wall comes out mottled */
const SAMPLES = 16
/** GTAO and its mean are worked out at this share of the picture's width and height */
const SCALE = 0.5
/** GTAO's noise repeats every 5 of its texels, so a 5 x 5 mean clears it */
const REACH = 2
/** a tap this far off the pixel's own plane counts for nothing: this many metres, and more with distance */
const OFF_PLANE = 0.04
const OFF_PLANE_SHARE = 0.004

const sizeOf = (texture: TextureNode): Vec2 => vec2(textureSize(texture, int(0)) as unknown as Node<'ivec2'>)

/** Metres in front of the camera (negative) for a depth as stored. */
function metresOf(camera: PerspectiveCamera): (stored: Node<'float'>) => Node<'float'> {
  const near = reference('near', 'float', camera)
  const far = reference('far', 'float', camera)
  return (stored) => perspectiveDepthToViewZ(stored, near, far)
}

/**
 * The mean of 5 x 5 of the occlusion's own texels (0 black, 1 clear) in x, leaving out those off the plane the pixel lies
 * on, with the pixel's depth in metres in y for `enlarged`. A flat surface's depth as stored is linear across the
 * picture, so its neighbours give the plane, with no normal needed.
 */
const smoothed = (occlusion: TextureNode, depth: TextureNode, camera: PerspectiveCamera) =>
  Fn(() => {
    const metres = metresOf(camera)
    const at = uv()
    const size = sizeOf(depth).toConst()
    // Whole texels, read at their middles: a half-size pixel's middle lies on the line between two, where rounding could
    // give a texel and its neighbour the same depth, and so no slope along whole rows of the picture.
    const texel = (place: Vec2) => place.mul(size).floor()
    const read = (whole: Vec2) => depth.sample(whole.add(0.5).div(size)).r
    const home = texel(at).toConst()
    const centre = read(home).toConst()
    /** the change of depth over one texel, from the side where it is smaller: the other may cross an edge */
    const slope = (step: Vec2) => {
      const ahead = read(home.add(step)).sub(centre).toConst()
      const behind = centre.sub(read(home.sub(step))).toConst()
      return ahead.abs().lessThan(behind.abs()).select(ahead, behind)
    }
    const slopes = vec2(slope(vec2(1, 0)), slope(vec2(0, 1))).toConst()
    const away = metres(centre).toConst()
    const reach = away.abs().mul(OFF_PLANE_SHARE).add(OFF_PLANE).toConst()

    const step = vec2(1, 1).div(sizeOf(occlusion)).toConst()
    const sum = float(0).toVar()
    const weights = float(0).toVar()
    const range = { start: -REACH, end: REACH, type: 'int' as const, condition: '<=' as const }
    Loop(range, range, ({ i, j }) => {
      const tap = at.add(vec2(float(i), float(j)).mul(step)).toConst()
      const there = texel(tap).toConst()
      const plane = centre.add(slopes.dot(there.sub(home)))
      const off = metres(read(there)).sub(metres(plane)).abs()
      const weight = float(1).sub(off.div(reach)).max(0.001).toConst()
      sum.addAssign(occlusion.sample(tap).r.mul(weight))
      weights.addAssign(weight)
    })
    return vec2(sum.div(weights), away)
  })() as Vec2

/** `smoothed` at full size: between its four nearest texels, taking most from those nearest the pixel in depth. */
const enlarged = (small: TextureNode, depth: TextureNode, camera: PerspectiveCamera) =>
  Fn(() => {
    const at = uv()
    const away = metresOf(camera)(depth.sample(at).r).toConst()
    const size = sizeOf(small).toConst()
    const corner = at.mul(size).sub(0.5).floor().toConst()
    const along = at.mul(size).sub(0.5).sub(corner).toConst()
    const sum = float(0).toVar()
    const weights = float(0).toVar()
    for (const x of [0, 1])
      for (const y of [0, 1]) {
        const tap = small.sample(corner.add(vec2(x + 0.5, y + 0.5)).div(size)).rg.toConst()
        const share = (x ? along.x : along.x.oneMinus()).mul(y ? along.y : along.y.oneMinus())
        const weight = share.add(0.001).div(tap.y.sub(away).abs().add(OFF_PLANE)).toConst()
        sum.addAssign(tap.x.mul(weight))
        weights.addAssign(weight)
      }
    return sum.div(weights)
  })() as Node<'float'>

export interface Occlusion {
  node: Node<'float'>
  /** outside's numbers or Walk's, with nothing rebuilt */
  setWalking: (walking: boolean) => void
  dispose: () => void
}

/** The New look's occlusion for a scene pass with this depth; dispose it with the pipeline that draws it. */
export function occlusionNode(depth: TextureNode, camera: PerspectiveCamera): Occlusion {
  const pass = ao(depth, null as unknown as Node, camera)
  pass.resolutionScale = SCALE
  pass.samples.value = SAMPLES
  const small = rtt(smoothed(pass.getTextureNode(), depth, camera), null, null, { resolutionScale: SCALE, format: RGFormat, depthBuffer: false })
  return {
    node: enlarged(small, depth, camera),
    setWalking: (walking) => {
      const { radius, strength } = occlusionAt(walking)
      pass.radius.value = radius
      pass.scale.value = strength
    },
    dispose: () => {
      pass.dispose()
      small.dispose()
    },
  }
}
