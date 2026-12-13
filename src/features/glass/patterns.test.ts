import { describe, expect, it } from 'vitest'
import { RepeatWrapping } from 'three'
import { PATTERN_TILE, patternHeights, patternNormals, patternTexture, tileIndex, type DrawnPattern } from './patterns'

const N = PATTERN_TILE
const PATTERNS: DrawnPattern[] = ['ribs', 'blocks', 'hammered']

/** the red and green of a normal-map pixel: its slope across u and v */
const slope = (map: Uint8Array, x: number, y: number) => {
  const i = tileIndex(x, y) * 4
  return [map[i], map[i + 1]]
}

describe('glass patterns (SPEC v21 rule R5)', () => {
  it.each(PATTERNS)('%s wraps: across each seam the normal steps no more than it does inside the tile', (pattern) => {
    const map = patternNormals(pattern)
    // The largest step between two neighbours inside the tile, across x and across y.
    let inside = 0
    for (let y = 0; y < N; y++) {
      for (let x = 0; x + 1 < N - 1; x++) {
        const [a, b] = [slope(map, x, y), slope(map, x + 1, y)]
        const [c, d] = [slope(map, y, x), slope(map, y, x + 1)]
        inside = Math.max(inside, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(c[0] - d[0]), Math.abs(c[1] - d[1]))
      }
    }
    for (let i = 0; i < N; i++) {
      // The left column against its right neighbour (the right column), and the bottom row against the top one.
      const [left, right] = [slope(map, 0, i), slope(map, N - 1, i)]
      const [bottom, top] = [slope(map, i, 0), slope(map, i, N - 1)]
      expect(Math.abs(left[0] - right[0])).toBeLessThanOrEqual(inside)
      expect(Math.abs(left[1] - right[1])).toBeLessThanOrEqual(inside)
      expect(Math.abs(bottom[0] - top[0])).toBeLessThanOrEqual(inside)
      expect(Math.abs(bottom[1] - top[1])).toBeLessThanOrEqual(inside)
    }
  })

  it.each(PATTERNS)('%s bends the light: its normals are not flat', (pattern) => {
    const map = patternNormals(pattern)
    let tilted = 0
    for (let i = 0; i < N * N; i++) if (Math.abs(map[i * 4] - 128) > 8 || Math.abs(map[i * 4 + 1] - 128) > 8) tilted++
    expect(tilted / (N * N)).toBeGreaterThan(0.2)
  })

  it('ribs vary across x only: every row is the same, and the normals lean only across u', () => {
    const heights = patternHeights('ribs')
    for (let y = 1; y < N; y++) for (let x = 0; x < N; x++) expect(heights[y * N + x]).toBe(heights[x])
    const map = patternNormals('ribs')
    for (let x = 0; x < N; x++) expect(slope(map, x, 0)[1]).toBe(128)
    // One rib per tile: the height rises from the edge to the middle, then falls.
    expect(heights[N / 2]).toBeGreaterThan(heights[0])
    expect(heights[N / 2]).toBeGreaterThan(heights[N - 1])
  })

  it('blocks: a sunk border round a pillowed face', () => {
    const heights = patternHeights('blocks')
    const at = (x: number, y: number) => heights[y * N + x]
    expect(at(0, 0)).toBe(0)
    expect(at(0, N / 2)).toBe(0)
    expect(at(N / 2, N / 2)).toBeGreaterThan(at(N / 4, N / 2))
    expect(at(N / 4, N / 2)).toBeGreaterThan(at(0, N / 2))
  })

  it('a pattern texture is made once, wraps, and holds the normal map', () => {
    const texture = patternTexture('hammered')
    expect(patternTexture('hammered')).toBe(texture)
    expect(texture.wrapS).toBe(RepeatWrapping)
    expect(texture.wrapT).toBe(RepeatWrapping)
    const image = texture.image as { width: number; data: Uint8Array }
    expect(image.width).toBe(N)
    expect(Array.from(image.data)).toEqual(Array.from(patternNormals('hammered')))
  })
})
