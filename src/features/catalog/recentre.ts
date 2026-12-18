// v40 (SPEC v40 rule 6): a normal map re-centred, so a map with a baked-in tilt does not light like a slightly turned
// surface. Each pixel's unit normal is rotated (about an axis in the XY plane, Rodrigues) by the one rotation that takes
// the map's mean unit normal to +Z, as scripts/photo-normalise.mjs does for v31's maps. Runs in the catalog's worker.

const unitInto = (data: ArrayLike<number>, i: number, out: [number, number, number]): void => {
  const x = data[i] / 127.5 - 1
  const y = data[i + 1] / 127.5 - 1
  const z = data[i + 2] / 127.5 - 1
  const l = Math.hypot(x, y, z) || 1
  out[0] = x / l
  out[1] = y / l
  out[2] = z / l
}

/** The mean of an RGBA normal map's unit normals. */
export function meanNormal(data: ArrayLike<number>): [number, number, number] {
  const v: [number, number, number] = [0, 0, 0]
  const m: [number, number, number] = [0, 0, 0]
  const n = data.length / 4
  for (let i = 0; i < data.length; i += 4) {
    unitInto(data, i, v)
    m[0] += v[0]
    m[1] += v[1]
    m[2] += v[2]
  }
  return n ? [m[0] / n, m[1] / n, m[2] / n] : [0, 0, 1]
}

/** The angle (degrees) between a mean normal and +Z. */
export const tiltDegrees = (m: readonly [number, number, number]): number => (Math.atan2(Math.hypot(m[0], m[1]), m[2]) * 180) / Math.PI

/**
 * Re-centres an RGBA normal map in place (alpha set to 255) and returns the tilt it had, in degrees. A map whose mean
 * points at or below the surface (no sensible rotation) is left as it is.
 */
export function recentreNormals(data: Uint8ClampedArray | Uint8Array): number {
  const before = meanNormal(data)
  const tilt = tiltDegrees(before)
  const length = Math.hypot(...before)
  if (!(length > 0) || before[2] <= 0) return tilt
  const a = before.map((v) => v / length)
  // the axis k = a × Z (normalised), the angle from a to Z: cos = a.z, sin = |a × Z|
  const sinT = Math.hypot(a[0], a[1])
  if (sinT === 0) return tilt
  const cosT = a[2]
  const kx = a[1] / sinT
  const ky = -a[0] / sinT
  const byte = (v: number) => Math.min(255, Math.max(0, Math.round((v + 1) * 127.5)))
  const v: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    unitInto(data, i, v)
    const dot = kx * v[0] + ky * v[1]
    data[i] = byte(v[0] * cosT + ky * v[2] * sinT + kx * dot * (1 - cosT))
    data[i + 1] = byte(v[1] * cosT - kx * v[2] * sinT + ky * dot * (1 - cosT))
    data[i + 2] = byte(v[2] * cosT + (kx * v[1] - ky * v[0]) * sinT)
    data[i + 3] = 255
  }
  return tilt
}
