// The glass lens (SPEC "Glass lens: patterned glass bends by distance", DECISIONS "Glass lens"): New's patterned and
// frosted glass (SPEC v21 R4) samples what is behind it where its exit ray reaches the distance behind, not where
// three's transmission ray leaves after `thickness` metres. This file holds what both renderers share and what can be
// tested without a GPU: the marks a lens material carries, the tuning knobs, and the math the shaders do (lensGPU.ts
// for WebGPU, lensGL.ts for WebGL) written once more in plain numbers, so the tests can hold the shaders to it.
// Plain three only: the WebGL page loads it, and must not fetch three's WebGPU build.
import { Vector4, type Material } from 'three'
import type { Glass, GlassPattern } from '../../core/types'
import { BLOCK_BORDER, BLOCK_PILLOW, PATTERN_STRENGTH, PATTERN_TILE } from './patterns'

/**
 * Rule 3: where nothing lies behind the pane (the sky) the distance behind is capped here, metres. About the lot's depth:
 * the sky is smooth, so past this the bend changes nothing visible, and a short cap keeps the sample on screen.
 */
export const LENS_MAX_BEHIND = 20

/**
 * Rule 4: WebGL's fixed distance behind, metres (its transmission target has no depth to read). The Optical Glass House's
 * garden lies about 6 m behind its street screen, so at 7 m the screen bends as WebGPU's does there.
 */
export const LENS_FIXED_BEHIND = 6

/**
 * The material property that marks a lens material, set to its glass's pattern ('none' is frosted). three copies a
 * material's properties onto the node material it builds and keys its shader by them (as PROBE_MARK and GLASS_MARK are),
 * so the lens shaders are told apart from every other material's, and from each other's by pattern. material.clone()
 * does not copy it: a copy that must draw the same takes it with copyLens.
 */
export const LENS_MARK = 'glassLens'

/**
 * The material property a block glass's lens reads its grid from (rule 5): a Vector4 of the tile (block and joint) across
 * and up, and the block's face across and up, metres. A Vector4 keys as every other object does, so block sizes share one
 * shader; the WebGPU shader reads it per draw (materialReference), the WebGL one as a uniform of the material.
 */
export const LENS_BLOCK = 'glassLensBlock'

export type LensMark = GlassPattern

const isLensMark = (value: unknown): value is LensMark => value === 'none' || value === 'ribs' || value === 'blocks' || value === 'hammered'

/** The lens mark a material (or the node material built from it) carries, or null for any other material. */
export function lensMarkOf(material: object): LensMark | null {
  const mark = (material as Record<string, unknown>)[LENS_MARK]
  return isLensMark(mark) ? mark : null
}

/**
 * Rule 5: the block grid a glass's lens works on, or null for a glass that has none. A v24 block (`glass.block`) is its
 * tile and face; a square block glass without one (v21) is its size, its face the size less the tile's border, the very
 * shapes its normal map draws (patterns.ts `blocks` and `blocksRect`).
 */
export function lensBlockOf(glass: Glass): Vector4 | null {
  if (glass.pattern !== 'blocks') return null
  const { block } = glass
  if (block) return new Vector4(block.w + block.joint, block.h + block.joint, block.w, block.h)
  const face = glass.size * (1 - BLOCK_BORDER)
  return new Vector4(glass.size, glass.size, face, face)
}

/**
 * The material property that keys a lens shader by the samples of the target it is drawn into. WebGPU's lens reads the
 * scene's depth, which it must declare multisampled or not, and three shares one shader across targets by the material's
 * key alone (NodeManager.getForRender). The page draws to the canvas (1 sample) and into the effects scene pass (4), so a
 * shader built for one was used for the other and WebGPU refused its pipeline (seen on 5206, 2026-12-17). three reads an
 * enumerable property into the key each time it keys a draw (RenderObject.getMaterialCacheKey), so this one is a getter
 * that asks the renderer the lens was installed in (lensGPU.ts installLens); WebGL never asks (an empty string).
 */
export const LENS_SAMPLES = 'glassLensSamples'

let samplesNow: () => string = () => ''

/** Sets where LENS_SAMPLES reads the current target's samples from (lensGPU.ts installLens). */
export function setLensSamples(read: () => string): void {
  samplesNow = read
}

/** Defines LENS_SAMPLES on a lens material: enumerable, so it is in the key; read live, so each target keys apart. */
function keyBySamples(material: Material): void {
  Object.defineProperty(material, LENS_SAMPLES, { enumerable: true, configurable: true, get: () => samplesNow() })
}

/** Marks a material made for `glass` (drawn through the transmission pass, SPEC v21 R4) as a lens material. */
export function markLens(material: Material, glass: Glass): void {
  const record = material as unknown as Record<string, unknown>
  record[LENS_MARK] = glass.pattern
  const block = lensBlockOf(glass)
  if (block) record[LENS_BLOCK] = block
  keyBySamples(material)
}

/** Gives a copy of a lens material (material.clone() leaves them out) the original's lens marks. */
export function copyLens(from: Material, to: Material): void {
  const source = from as unknown as Record<string, unknown>
  const target = to as unknown as Record<string, unknown>
  if (lensMarkOf(from) === null) return
  target[LENS_MARK] = source[LENS_MARK]
  if (source[LENS_BLOCK]) target[LENS_BLOCK] = source[LENS_BLOCK]
  keyBySamples(to)
}

/** A tuning value both renderers read live: WebGL holds the object itself as a uniform, WebGPU copies it each render. */
export interface LensKnob {
  value: number
}

/**
 * Starting values (rule 5: tuned against the 2026-12-07 photo; live dev knobs while tuning, see exposeLensKnobs). The
 * arithmetic: a block face of curvature c (1 / R) is a thin lens of power (n - 1) c, so with the camera L metres before
 * the pane and the scene D metres behind it a block's content is scaled by (L + D) / L - D (n - 1) c (lensMagnification).
 * Near 0 a block shows one patch; L = 7, D = 6 gives c = 0.62 (R = 1.6 m). With it, at 1.5 m a block shows a piece of
 * the garden 3.1 times its own width (plain glass: 5), and at 20 m an upside-down piece about half its width.
 */
export const LENS_START = {
  /** a block face's curvature, 1 / R, per metre (0: flat faces) */
  curvature: 0.62,
  /**
   * a block's fixed tilt, at most this slope either way on each axis: it moves the block's piece by (n - 1) x tilt x D,
   * 9 cm at 6 m behind, about one course of the garden seen through the screen at 7 m
   */
  tilt: 0.03,
  /** the in-block lens fades in from this many pixels per course (the tile's shorter side) ... */
  fadeFrom: 3,
  /** ... to full at this many: a 56 mm course is about 9 px at 7 m, 2 to 3 px from the street */
  fadeTo: 6,
  /** LENS_MAX_BEHIND, metres (WebGPU) */
  maxBehind: LENS_MAX_BEHIND,
  /** LENS_FIXED_BEHIND, metres (WebGL) */
  fixedBehind: LENS_FIXED_BEHIND,
  /**
   * how much of the ribs' normal map bends the exit ray (rule 6; the material's normalScale, which lights the glass, is
   * left alone). A rib of size p has crest curvature 2 pi / p in its map, so a 2 cm rib at 0.02 scales a scene 3 m behind
   * by 2 - 3 x 0.5 x 0.02 x 314 = -7.4 from 3 m: an inverted strip a few ribs wide, where 1 gave -469 (a scramble).
   */
  ribs: 0.02,
  /**
   * as ribs, for hammered (times its normalScale 0.8): a 5 cm tile's dimples have about 180 per metre of curvature, a
   * diverging lens, so 0.02 spreads a scene 3 m behind 2 + 3 x 0.5 x 0.016 x 180 = 6.3 times from 3 m
   */
  hammered: 0.02,
  /**
   * as ribs, for the blocks' map: what is left of it once the lens takes its pillow out is the 45 degree bevel at the
   * joints, which at 0.3 bends the joints' view 0.15 rad, a fine broken line between the blocks
   */
  blocks: 0.3,
} as const

export type LensKnobName = keyof typeof LENS_START

/** The live knobs, one object per value, shared by every lens shader. */
export const lensKnobs: Record<LensKnobName, LensKnob> = Object.fromEntries(
  Object.entries(LENS_START).map(([name, value]) => [name, { value }]),
) as Record<LensKnobName, LensKnob>

/** The knob holding how much of a pattern's normal map bends the exit ray (rule 6); frosted glass has no map. */
export const mapStrengthKnob = (mark: LensMark): LensKnob => (mark === 'none' ? NO_MAP : lensKnobs[mark])
const NO_MAP: LensKnob = { value: 0 }

/** the block's pillow (patterns.ts) as a share of the tile's shorter side: its height in metres over that side */
export const PILLOW_SHARE = BLOCK_PILLOW / PATTERN_TILE
/** the blocks' normalScale, which the pillow in the map is scaled by before the lens takes it out */
export const BLOCK_MAP_SCALE = PATTERN_STRENGTH.blocks
/** below this the lens normal is turned too far from the camera to bend by (a bevel seen edge on): the face is used */
export const LENS_FACING_MIN = 0.05

// The shaders' math, in plain numbers. Vectors are [x, y, z]; `view` points from the pane to the camera, normals face
// the camera, slopes are the normal's lean (minus the height's gradient), so a face bulging toward the camera leans
// away from its middle.

export type Vec3 = readonly [number, number, number]
export type Vec2 = readonly [number, number]

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(a[0], a[1], a[2]))

/** GLSL's and WGSL's refract: `incident` and `normal` unit, the normal against the incident; zero past total reflection. */
export function refract(incident: Vec3, normal: Vec3, eta: number): Vec3 {
  const cosI = dot(normal, incident)
  const k = 1 - eta * eta * (1 - cosI * cosI)
  if (k < 0) return [0, 0, 0]
  return add(scale(incident, eta), scale(normal, -(eta * cosI + Math.sqrt(k))))
}

/**
 * Rule 2, the exit ray: the view ray bent in at the lens normal and out at the pane's flat back face (whose normal is the
 * face's). A lens normal equal to the face gives the view ray itself, at any angle: frosted glass shifts nothing. Where
 * the back face reflects it all (a steep bevel seen at a slant) the ray inside the glass goes on instead, so the result is
 * never zero.
 */
export function exitDirection(view: Vec3, lensNormal: Vec3, face: Vec3, ior: number): Vec3 {
  const inside = refract(scale(view, -1), lensNormal, 1 / ior)
  const out = refract(inside, face, ior)
  return dot(out, out) > 0 ? normalize(out) : normalize(inside)
}

/**
 * The normal the exit ray is bent at: the face, leaned by `strength` times the pattern's own lean (the shading normal's,
 * rules 2 and 6) and by `slope` along the glass's u and v (rule 5's per-block term). A result turned from the camera by
 * less than LENS_FACING_MIN is the face itself.
 */
export function lensNormal(view: Vec3, shading: Vec3, face: Vec3, tangent: Vec3, bitangent: Vec3, strength: number, slope: Vec2): Vec3 {
  const along = dot(shading, face)
  const lean = scale(add(shading, scale(face, -along)), 1 / Math.max(along, 1e-3))
  const leaned = normalize(add(add(face, scale(lean, strength)), add(scale(tangent, slope[0]), scale(bitangent, slope[1]))))
  return dot(leaned, view) > LENS_FACING_MIN ? leaned : face
}

/** One round of the PCG hash on a 32-bit unsigned integer, as the shaders write it (uint wraps). */
export function pcg(value: number): number {
  const state = (Math.imul(value >>> 0, 747796405) + 2891336453) >>> 0
  const word = Math.imul(((state >>> ((state >>> 28) + 4)) ^ state) >>> 0, 277803737) >>> 0
  return ((word >>> 22) ^ word) >>> 0
}

/** the second axis's hash is the first's seed with these bits flipped */
export const HASH_FLIP = 0x6a09e667
/** the block index's seed: its column times this, plus its row (both as 32-bit words) */
export const HASH_COLUMN = 0x9e3779b9

/** Rule 5's fixed tilt: two numbers in [0, 1) for a block, from its column and row alone (the same every frame). */
export function blockHash(column: number, row: number): Vec2 {
  const seed = (Math.imul(column | 0, HASH_COLUMN) + (row | 0)) >>> 0
  return [pcg(seed) / 4294967296, pcg((seed ^ HASH_FLIP) >>> 0) / 4294967296]
}

/** Rule 5's fade: 0 where a course covers `from` pixels or fewer, 1 from `to`, smooth between (any order is safe). */
export function blockFade(pixels: number, from: number, to: number): number {
  const t = Math.min(1, Math.max(0, (pixels - from) / Math.max(to - from, 1e-3)))
  return t * t * (3 - 2 * t)
}

/**
 * The lean the block's normal map gives its face (patterns.ts: the pillow, height P (1 - a^2)(1 - b^2) with a and b the
 * offset over the face's half sizes, and P the pillow's share of the tile's shorter side), at an offset (x, y) metres from
 * the block's middle; 0 off the face. The lens takes it out of the map's lean and puts its own curvature in.
 */
export function pillowSlope(x: number, y: number, block: Vector4): Vec2 {
  const halfU = block.z / 2
  const halfV = block.w / 2
  const a = Math.abs(x) / halfU
  const b = Math.abs(y) / halfV
  if (a >= 1 || b >= 1) return [0, 0]
  const height = PILLOW_SHARE * Math.min(block.x, block.y)
  return [(2 * height * x * (1 - b * b)) / (halfU * halfU), (2 * height * y * (1 - a * a)) / (halfV * halfV)]
}

/** The knobs' values that shape rule 5's per-block term. */
export interface BlockKnobs {
  curvature: number
  tilt: number
  /** the blocks' map strength (rule 6's knob for blocks) */
  strength: number
}

/**
 * Rule 5's per-block term at a point of the glass, `tile` its UVs over the tile (so a block is one unit square, its
 * middle at the half): the face's own lean as a lens, curvature times the offset from the block's middle, less the
 * pillow its map already leans by, both faded by `fade`, plus the block's fixed tilt. Returned as a lean along u and v.
 */
export function blockSlope(tile: Vec2, block: Vector4, fade: number, knobs: BlockKnobs): Vec2 {
  const column = Math.floor(tile[0])
  const row = Math.floor(tile[1])
  const x = (tile[0] - column - 0.5) * block.x
  const y = (tile[1] - row - 0.5) * block.y
  const [pu, pv] = pillowSlope(x, y, block)
  const [hu, hv] = blockHash(column, row)
  const pillow = knobs.strength * BLOCK_MAP_SCALE
  return [
    fade * (knobs.curvature * x - pillow * pu) + knobs.tilt * (2 * hu - 1),
    fade * (knobs.curvature * y - pillow * pv) + knobs.tilt * (2 * hv - 1),
  ]
}

/** Rule 5's arithmetic: how much a block of curvature c scales what is D metres behind it, seen from L metres before it. */
export const lensMagnification = (before: number, behind: number, curvature: number, ior: number) =>
  (before + behind) / before - behind * (ior - 1) * curvature

/** What a page sees as `window.__lens` (dev builds only, see exposeLensKnobs). */
export type LensConsole = Record<LensKnobName | 'R', number> & { show(): Record<LensKnobName, number>; reset(): void }

/**
 * Dev builds only (rule 5: live knobs while tuning, removed before merge): `window.__lens`, one property per knob, read
 * and set from the console; every lens shader follows at its next frame, no reload. `R` is 1 / curvature.
 */
export function exposeLensKnobs(target: object): LensConsole {
  const values = () => Object.fromEntries(Object.entries(lensKnobs).map(([name, knob]) => [name, knob.value])) as Record<LensKnobName, number>
  const hook = {
    show: values,
    reset: () => {
      for (const name of Object.keys(LENS_START) as LensKnobName[]) lensKnobs[name].value = LENS_START[name]
    },
  } as LensConsole
  for (const name of Object.keys(LENS_START) as LensKnobName[]) {
    Object.defineProperty(hook, name, {
      enumerable: true,
      get: () => lensKnobs[name].value,
      set: (value: number) => {
        lensKnobs[name].value = Number(value)
      },
    })
  }
  Object.defineProperty(hook, 'R', {
    enumerable: true,
    get: () => (lensKnobs.curvature.value === 0 ? Infinity : 1 / lensKnobs.curvature.value),
    set: (value: number) => {
      lensKnobs.curvature.value = Number(value) > 0 && Number.isFinite(Number(value)) ? 1 / Number(value) : 0
    },
  })
  ;(target as { __lens?: LensConsole }).__lens = hook
  return hook
}

if (import.meta.env.DEV && typeof window !== 'undefined') exposeLensKnobs(window)
