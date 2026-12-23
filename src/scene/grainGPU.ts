// Film grain for the WebGPU trial (ROADMAP B4), written as the WebGL look's grain is: postprocessing's Noise effect
// with the SOFT_LIGHT blend (postprocessing build/index.js: noise_default, soft_light_default; its opacity by look is
// occlusion.ts's GRAIN). It is
// reproduced line for line so the two renderers show the same picture; the odd-looking maths is postprocessing's.
// Three's own film node only brightens, which is why it is not used.
import { float, max, mix, rand, sqrt, step, uv, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'

/** Nodes, as the TSL functions return them. */
type Vec3Node = Node<'vec3'>
type FloatNode = Node<'float'>

/**
 * The grain laid over `colour` (linear, after tone mapping and glow). The noise is one value per pixel, changing every
 * frame (`rand(uv * (1 + time))`, as postprocessing has it); `time` is the caller's, so a resting page can hold it.
 */
export function softLightGrain(colour: Vec3Node, opacity: FloatNode, time: FloatNode): Vec3Node {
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
  return mix(dst, c, opacity)
}
