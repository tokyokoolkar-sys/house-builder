// v51: haze.ts drawn in WebGPU, over the scene's picture and before the glow and the tone mapping.
import { Color, Vector2, type PerspectiveCamera } from 'three'
import { exp, float, Fn, getViewPosition, length, max, mix, uniform, uv, vec2, vec4 } from 'three/tsl'
import type { Node, TextureNode } from 'three/webgpu'

/** the haze now; one set, as there is one canvas */
export const HAZE = { color: uniform(new Color()), density: uniform(0), half: uniform(new Vector2()) }

/** `colour` seen through the haze: the sky, at the depth nothing is drawn at, stays as it is. */
export const hazed = (colour: Node<'vec4'>, depth: TextureNode, camera: PerspectiveCamera): Node<'vec4'> => {
  const unproject = uniform(camera.projectionMatrixInverse)
  const place = uniform(camera.matrixWorld)
  return Fn(() => {
    const at = uv()
    const stored = depth.sample(at).r.toConst()
    const world = place.mul(vec4(getViewPosition(at, stored, unproject), 1)).xyz.toConst()
    const beyond = length(max(vec2(world.x, world.z).abs().sub(HAZE.half), 0))
    const share = float(1).sub(exp(beyond.mul(HAZE.density).negate()))
    const drawn = colour.toConst()
    return vec4(mix(drawn.rgb, HAZE.color, stored.lessThan(1).select(share, 0)), drawn.a)
  })() as Node<'vec4'>
}
