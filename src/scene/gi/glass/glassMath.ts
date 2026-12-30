// v35 traced glass (design E, B): the maths of a traced pane that can be checked by hand, in plain numbers. The shader
// (traceCasts.ts, traceNodes.ts) does the same sums in WGSL and TSL with these constants; change both together.
import { Vector3 } from 'three'
import { LAYER_SIZE } from './textureLayers'

/** glass's index of refraction */
export const GLASS_IOR = 1.5
/** glass's reflectance head on (Schlick's F0) */
export const GLASS_F0 = 0.04
/** below this cosine a ray is taken as this edge-on: a path's divisor never reaches 0 */
export const EDGE_COS = 0.05
/** how far (m) a drawn pane may sit inside its unit's face and still be the outer one */
export const OUTER_TOLERANCE = 0.0005
/** the ray cone's footprint is not taken narrower than at this cosine (a grazing hit would ask for a coarse mip) */
export const CONE_COS_FLOOR = 0.2
/** a rough pane's reflection blurs with distance: log2(1 + REFLECTION_BLUR x roughness x distance) more mips */
export const REFLECTION_BLUR = 8

/** Schlick's reflectance at this cosine between the ray and the normal. */
export function schlick(cosine: number, f0 = GLASS_F0): number {
  const c = Math.min(Math.max(cosine, 0), 1)
  return f0 + (1 - f0) * (1 - c) ** 5
}

/** GLSL's refract: d (unit) through a surface whose normal n faces against it, eta = n1 / n2; null on total reflection. */
export function refract(d: Vector3, n: Vector3, eta: number, target = new Vector3()): Vector3 | null {
  const cosine = n.dot(d)
  const k = 1 - eta * eta * (1 - cosine * cosine)
  if (k < 0) return null
  return target.copy(d).multiplyScalar(eta).addScaledVector(n, -(eta * cosine + Math.sqrt(k)))
}

const _inward = new Vector3()
const _outward = new Vector3()
const _bent = new Vector3()

/**
 * Where a view ray entering a unit at p leaves its far face, in one step (design E): through `glass` metres of glass,
 * bent into it and back out to d by parallel faces, and `depth - glass` of air along d. d is the ray (unit); n the
 * unit's axis (unit, either sign: taken pointing into the unit). Head on that is p + n x depth; at an angle each glass
 * layer of thickness t shifts the ray sideways by t sin(θ - θr) / cos θr and the air not at all.
 */
export function glassExit(p: Vector3, d: Vector3, n: Vector3, glass: number, depth: number, target = new Vector3()): Vector3 {
  const inward = _inward.copy(n).multiplyScalar(n.dot(d) >= 0 ? 1 : -1)
  const cosD = Math.max(d.dot(inward), EDGE_COS)
  const bent = refract(d, _outward.copy(inward).negate(), 1 / GLASS_IOR, _bent) ?? _bent.copy(d)
  const cosR = Math.max(bent.dot(inward), EDGE_COS)
  return target
    .copy(p)
    .addScaledVector(bent, glass / cosR)
    .addScaledVector(d, Math.max(depth - glass, 0) / cosD)
}

/**
 * v57: back at the near face, on the line the ray leaves by (glassExit). Close to the frame a ray meets it within the glass's depth, so from
 * the far face it would start inside the frame, and see nothing.
 */
export function glassStart(p: Vector3, d: Vector3, n: Vector3, glass: number, depth: number, target = new Vector3()): Vector3 {
  return glassExit(p, d, n, glass, depth, target).addScaledVector(d, -depth / Math.max(Math.abs(d.dot(n)), EDGE_COS))
}

/** A pane as the outer-pane test reads it from its record (m): its z in the unit, half its depth, the unit's depth. */
export interface PaneSlot {
  z: number
  half: number
  depth: number
}

/**
 * Whether this pane is the unit's outer pane on the camera's side (design E): the one that draws the traced colour
 * while the unit's others draw nothing. `towardCamera` is the pane's local +Z (the unit's axis) dotted with the vector
 * to the camera. A one-pane unit (z 0, half = depth / 2) is outer from both sides.
 */
export function isOuterPane({ z, half, depth }: PaneSlot, towardCamera: number): boolean {
  const side = towardCamera >= 0 ? 1 : -1
  return z * side + half >= depth / 2 - OUTER_TOLERANCE
}

/** The ray cone's spread per pixel (radians, small-angle): a pixel's footprint is this times the distance. */
export function coneSpread(fovDegrees: number, viewportHeight: number): number {
  return (2 * Math.tan((fovDegrees * Math.PI) / 360)) / viewportHeight
}

/** One textured hit as the ray cone sees it. */
export interface ConeHit {
  /** coneSpread */
  spread: number
  /** the cone's length to the hit: camera to the pane plus pane to the hit (flat glass does not widen it) */
  distance: number
  /** the map's largest repeat (its uv units per metre of surface) */
  repeat: number
  /** cosine between the ray and the hit's normal */
  cosine: number
  /** on a reflection: the pane's roughness and the reflected ray's length, which blur the hit further */
  roughness?: number
  reflected?: number
}

/**
 * The mip a hit's maps are read at (design B, no derivatives on a ray): the cone's width at the hit in texels of a
 * LAYER_SIZE layer, widened at a slant, plus a rough reflection's blur; never below 0.
 */
export function rayConeLod({ spread, distance, repeat, cosine, roughness = 0, reflected = 0 }: ConeHit): number {
  const width = spread * distance
  const texels = (width * repeat * LAYER_SIZE) / Math.max(Math.abs(cosine), CONE_COS_FLOOR)
  const lod = Math.log2(Math.max(texels, 1e-8)) + Math.log2(1 + REFLECTION_BLUR * roughness * reflected)
  return Math.max(lod, 0)
}
