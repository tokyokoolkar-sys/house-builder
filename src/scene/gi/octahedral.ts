// v29 DDGI (Majercik et al. 2019): the maths the GPU code uses, in plain TypeScript so the tests can pin it. The WGSL in
// ddgiKernels.ts and the TSL in DDGIVolume.ts use these same formulas; change them together.

export type Vec2 = [number, number]
export type Vec3 = [number, number, number]

/** interior texels per side of a probe's irradiance map, and of its distance map */
export const IRRADIANCE_TEXELS = 8
export const DISTANCE_TEXELS = 16
/** probes per row of an atlas; each probe's tile is its map plus a one-texel border */
export const ATLAS_COLUMNS = 64

/** the paper's weights: a probe behind the surface still counts a little, and the visibility test has a floor */
export const BACK_FACE_FLOOR = 0.2
export const VISIBILITY_FLOOR = 0.05
/** weights under this are crushed toward zero, so a nearly hidden probe does not light the surface at all */
export const CRUSH_THRESHOLD = 0.2
/** how sharply a distance texel gathers the rays near its direction */
export const DISTANCE_EXPONENT = 50
/** the surface point moves this share of the probe spacing toward the normal and the viewer before the lookup */
export const SELF_SHADOW_BIAS = 0.3

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const signNotZero = (v: number) => (v >= 0 ? 1 : -1)
const normalize = (v: Vec3): Vec3 => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/** A unit direction to the octahedral square [-1, 1]^2: the upper half folds flat, the lower half folds over the corners. */
export function octEncode(v: Vec3): Vec2 {
  const l1 = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) || 1
  const x = v[0] / l1
  const y = v[1] / l1
  if (v[2] >= 0) return [x, y]
  return [(1 - Math.abs(y)) * signNotZero(x), (1 - Math.abs(x)) * signNotZero(y)]
}

/** The inverse of octEncode: a point of the square back to a unit direction. */
export function octDecode(o: Vec2): Vec3 {
  const z = 1 - Math.abs(o[0]) - Math.abs(o[1])
  if (z >= 0) return normalize([o[0], o[1], z])
  return normalize([(1 - Math.abs(o[1])) * signNotZero(o[0]), (1 - Math.abs(o[0])) * signNotZero(o[1]), z])
}

/** The direction a map texel stands for: its centre on the square. */
export function texelDirection(x: number, y: number, texels: number): Vec3 {
  return octDecode([((x + 0.5) / texels) * 2 - 1, ((y + 0.5) / texels) * 2 - 1])
}

const GOLDEN = (Math.sqrt(5) + 1) / 2

/** Ray i of n, spread evenly over the sphere (spherical Fibonacci); the GPU turns the whole set by a fresh rotation each frame. */
export function sphericalFibonacci(i: number, n: number): Vec3 {
  const phi = 2 * Math.PI * ((i * (GOLDEN - 1)) % 1)
  const cosTheta = 1 - (2 * i + 1) / n
  const sinTheta = Math.sqrt(Math.min(1, Math.max(0, 1 - cosTheta * cosTheta)))
  return [Math.cos(phi) * sinTheta, Math.sin(phi) * sinTheta, cosTheta]
}

/**
 * The paper's visibility weight from a probe's distance map (mean and mean square of the distance it sees that way):
 * 1 when the point is no further than the mean, else Chebyshev's bound on the chance it is still in view, cubed.
 */
export function chebyshevWeight(distance: number, mean: number, meanSquared: number): number {
  if (distance <= mean) return 1
  const variance = Math.abs(mean * mean - meanSquared)
  const past = distance - mean
  const bound = variance / (variance + past * past)
  return Math.max(0, bound * bound * bound)
}

/** The paper's back-face weight: a probe behind the surface counts less, never nothing. */
export function backFaceWeight(toProbe: Vec3, normal: Vec3): number {
  const facing = (dot(toProbe, normal) + 1) / 2
  return facing * facing + BACK_FACE_FLOOR
}

/** A probe's weight before the trilinear share: back face, visibility (floored), and the crush of tiny weights. */
export function probeWeight(toProbe: Vec3, normal: Vec3, distance: number, mean: number, meanSquared: number): number {
  let weight = backFaceWeight(toProbe, normal) * Math.max(VISIBILITY_FLOOR, chebyshevWeight(distance, mean, meanSquared))
  weight = Math.max(1e-6, weight)
  if (weight < CRUSH_THRESHOLD) weight *= (weight * weight) / (CRUSH_THRESHOLD * CRUSH_THRESHOLD)
  return weight
}

/** Where a probe's tile starts in its atlas (texels): probes fill rows of ATLAS_COLUMNS. */
export function tileOrigin(probe: number, tile: number): Vec2 {
  return [(probe % ATLAS_COLUMNS) * tile, Math.floor(probe / ATLAS_COLUMNS) * tile]
}

/**
 * The texel a tile texel takes its value from. Interior texels are themselves. The one-texel border copies the interior
 * texel across the octahedral seam (an edge row or column mirrored, a corner from the opposite corner), so bilinear
 * filtering at an edge blends with the directions that really neighbour it. x and y count from the tile's corner,
 * border included (0 and texels + 1 are the border).
 */
export function borderSource(x: number, y: number, texels: number): Vec2 {
  const edge = texels + 1
  const onRow = y === 0 || y === edge
  const onColumn = x === 0 || x === edge
  if (onRow && onColumn) return [x === edge ? 1 : texels, y === edge ? 1 : texels]
  if (onRow) return [edge - x, y === 0 ? 1 : texels]
  if (onColumn) return [x === 0 ? 1 : texels, edge - y]
  return [x, y]
}
