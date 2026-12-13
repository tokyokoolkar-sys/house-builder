// Film grain for the WebGPU trial (ROADMAP B4), written as the WebGL look's grain is: postprocessing's Noise effect
// with the SOFT_LIGHT blend at opacity 0.4 (postprocessing build/index.js: noise_default, soft_light_default). It is
// reproduced line for line so the two renderers show the same picture; the odd-looking maths is postprocessing's.
// Three's own film node only brightens, which is why it is not used.
import { float, max, mix, rand, sqrt, step, time, uv, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'

/** A vec3 node, as the TSL functions return it. */
type Vec3Node = Node<'vec3'>

/** Postprocessing's Noise effect is blended at this opacity in the WebGL look. */
export const GRAIN_OPACITY = 0.4

/**
 * The grain laid over `colour` (linear, after tone mapping and glow). The noise is one value per pixel, changing every
 * frame (`rand(uv * (1 + time))`, as postprocessing has it).
 */
export function softLightGrain(colour: Vec3Node, opacity: number): Vec3Node {
  const dst = colour
  // postprocessing's noise is grey: the same value in all three channels.
  const noise = rand(uv().mul(float(1).add(time)))
  const src = vec3(noise, noise, noise)
  const one = vec3(1, 1, 1)
  const src2 = src.mul(2)
  const d = dst.add(src2.sub(one))
  const w = step(vec3(0.5, 0.5, 0.5), src)
  // The guard keeps sqrt off tiny negative colours, which would give NaN.
  const a = dst.sub(one.sub(src2).mul(dst).mul(one.sub(dst)))
  const b = mix(
    d.mul(sqrt(max(dst, vec3(0, 0, 0))).sub(dst)),
    d.mul(dst).mul(dst.mul(16).sub(12).mul(dst).add(3)),
    w.mul(one.sub(step(vec3(0.25, 0.25, 0.25), dst))),
  )
  const c = mix(a, b, w)
  return mix(dst, c, float(opacity))
}
