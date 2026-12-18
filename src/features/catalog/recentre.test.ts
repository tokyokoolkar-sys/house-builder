import { describe, expect, it } from 'vitest'
import { meanNormal, recentreNormals, tiltDegrees } from './recentre'

/** an RGBA map of n pixels, every one the given unit normal */
function mapOf(normals: [number, number, number][]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(normals.length * 4)
  normals.forEach(([x, y, z], p) => {
    data.set([(x + 1) * 127.5, (y + 1) * 127.5, (z + 1) * 127.5, 255], p * 4)
  })
  return data
}

const tilted = (deg: number, towardsX: number, towardsY: number): [number, number, number] => {
  const r = (deg * Math.PI) / 180
  const l = Math.hypot(towardsX, towardsY)
  return [(Math.sin(r) * towardsX) / l, (Math.sin(r) * towardsY) / l, Math.cos(r)]
}

describe('re-centring a normal map (SPEC v40 rule 6)', () => {
  it('takes a tilted map back to a mean of +Z and reports the tilt it had', () => {
    const data = mapOf(Array.from({ length: 64 }, (_, i) => (i % 2 ? tilted(30, 1, 0.5) : tilted(14, 1, 0.5))))
    const tilt = recentreNormals(data)
    expect(tilt).toBeGreaterThan(20)
    expect(tilt).toBeLessThan(24)
    expect(tiltDegrees(meanNormal(data))).toBeLessThan(0.6)
  })
  it('keeps the bumps: the spread between normals stays', () => {
    const a = tilted(40, 1, 0)
    const b = tilted(10, 1, 0)
    const data = mapOf([a, b])
    recentreNormals(data)
    const [na, nb] = [0, 4].map((i) => {
      const v = [data[i] / 127.5 - 1, data[i + 1] / 127.5 - 1, data[i + 2] / 127.5 - 1]
      const l = Math.hypot(...v)
      return v.map((x) => x / l)
    })
    const angle = (Math.acos(na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]) * 180) / Math.PI
    // 8 bits a channel: within a degree
    expect(Math.abs(angle - 30)).toBeLessThan(1)
  })
  it('leaves a flat map flat, to a byte (a flat pixel is stored as 128, 128, 255: a third of a degree)', () => {
    const data = mapOf([
      [0, 0, 1],
      [0, 0, 1],
    ])
    const copy = data.slice()
    expect(recentreNormals(data)).toBeLessThan(0.5)
    data.forEach((v, i) => expect(Math.abs(v - copy[i])).toBeLessThanOrEqual(1))
  })
  it('leaves a map whose mean points away from the surface alone', () => {
    const data = mapOf([[0, 0, -1]])
    const copy = data.slice()
    recentreNormals(data)
    expect([...data]).toEqual([...copy])
  })
})
