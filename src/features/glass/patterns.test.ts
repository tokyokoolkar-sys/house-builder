import { describe, expect, it } from 'vitest'
import { RepeatWrapping } from 'three'
import { blockTexture, blocksRect, PATTERN_TILE, patternHeights, patternNormals, patternTexture, patternTextureCount, tileIndex, type DrawnPattern } from './patterns'

const N = PATTERN_TILE
/** the bevel is the first few pixels inside the joint's edge */
const BEVEL_CHECK = 4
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

/** v24 (SPEC v24 G1): the joint's share of a block tile, across and up, from the block's metres */
const jointShares = (w: number, h: number, joint: number) => ({ jointU: joint / (w + joint), jointV: joint / (h + joint) })

describe('rectangular blocks (SPEC v24 G1, G2)', () => {
  it('a 235 x 50 mm block with 6 mm joints has the joint shares about 0.025 across and 0.107 up', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    expect(jointU).toBeCloseTo(0.025, 2)
    expect(jointV).toBeCloseTo(0.107, 2)
  })

  it('the tile is as long up as the block is high, in the same pixels of metre', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    const { cols, rows } = blocksRect(jointU, jointV)
    expect(cols).toBe(PATTERN_TILE)
    expect(rows / cols).toBeCloseTo(0.056 / 0.241, 1)
  })

  it('the joint is lower than the face, and the face rises to its middle', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    const { cols, rows, lum } = blocksRect(jointU, jointV)
    const middleRow = Math.floor(rows / 2) * cols
    expect(lum[middleRow]).toBe(0)
    expect(lum[middleRow + Math.floor(cols / 2)]).toBeGreaterThan(lum[middleRow + Math.floor(cols / 4)])
    expect(lum[middleRow + Math.floor(cols / 4)]).toBeGreaterThan(0)
  })

  it('the tile wraps on the joint: its left and right columns, and its top and bottom rows, match', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    const { cols, rows, lum } = blocksRect(jointU, jointV)
    for (let y = 0; y < rows; y++) expect(lum[y * cols]).toBe(lum[y * cols + cols - 1])
    for (let x = 0; x < cols; x++) expect(lum[x]).toBe(lum[(rows - 1) * cols + x])
  })

  it('a zero joint keeps the block\'s shape: a 235 x 50 block with no joint is a 256 x 54 tile, not a square', () => {
    const shape = 50 / 235
    const { cols, rows, lum } = blocksRect(0, 0, shape)
    expect(cols).toBe(PATTERN_TILE)
    expect(rows).toBe(Math.round(PATTERN_TILE * shape))
    expect(rows / cols).toBeCloseTo(shape, 2)
    // The edge is the lowest part of the tile, the face above it.
    expect(lum[Math.floor(rows / 2) * cols]).toBeLessThan(lum[Math.floor(rows / 2) * cols + Math.floor(cols / 2)])
  })

  it('a block tile is made once per joint shares, and a joint\'s shape is its shares', () => {
    const a = blockTexture(0.025, 0.107, 0.232)
    expect(blockTexture(0.025, 0.107, 0.9)).toBe(a)
    expect(blockTexture(0.025, 0.2, 0.232)).not.toBe(a)
  })

  it('the shares are rounded to 3 decimals, so near values share one tile', () => {
    expect(blockTexture(0.0251, 0.1071, 0.232)).toBe(blockTexture(0.025, 0.107, 0.232))
  })

  it('widths 20 to 400 mm at 50 mm high with 6 mm joints make at most about 120 height fields', () => {
    const before = patternTextureCount()
    for (let mm = 20; mm <= 400; mm++) {
      const { jointU, jointV } = jointShares(mm / 1000, 0.05, 0.006)
      blockTexture(jointU, jointV, (0.05 + 0.006) / (mm / 1000 + 0.006))
    }
    expect(patternTextureCount() - before).toBeLessThanOrEqual(120)
  })

  it('the face is gentle: its steepest slope, bevel left out, is under 0.3 for 235 x 50 mm with 6 mm joints', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    const { cols, rows, lum } = blocksRect(jointU, jointV, 0.056 / 0.241)
    const innerU = cols / 2 - (cols * jointU) / 2
    const innerV = rows / 2 - (rows * jointV) / 2
    let steepest = 0
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const dx = Math.abs(x + 0.5 - cols / 2)
        const dy = Math.abs(y + 0.5 - rows / 2)
        if (Math.min(innerU - dx, innerV - dy) < 8) continue
        steepest = Math.max(steepest, Math.abs(lum[y * cols + x + 1] - lum[y * cols + x - 1]) / 2, Math.abs(lum[(y + 1) * cols + x] - lum[(y - 1) * cols + x]) / 2)
      }
    }
    expect(steepest).toBeLessThan(0.3)
  })

  it('the bevel slopes across and up agree within 20%, and both are 45 degrees', () => {
    const { jointU, jointV } = jointShares(0.235, 0.05, 0.006)
    const { cols, rows, lum } = blocksRect(jointU, jointV, 0.056 / 0.241)
    const innerU = cols / 2 - (cols * jointU) / 2
    const innerV = rows / 2 - (rows * jointV) / 2
    const midRow = Math.floor(rows / 2)
    const midCol = Math.floor(cols / 2)
    // The steepest step across the bevel on the middle row, and up it on the middle column.
    let across = 0
    for (let x = 0; x + 1 < cols; x++) {
      const dx = Math.abs(x + 0.5 - cols / 2)
      if (innerU - dx < 0 || innerU - dx > BEVEL_CHECK) continue
      across = Math.max(across, Math.abs(lum[midRow * cols + x + 1] - lum[midRow * cols + x]))
    }
    let up = 0
    for (let y = 0; y + 1 < rows; y++) {
      const dy = Math.abs(y + 0.5 - rows / 2)
      if (innerV - dy < 0 || innerV - dy > BEVEL_CHECK) continue
      up = Math.max(up, Math.abs(lum[(y + 1) * cols + midCol] - lum[y * cols + midCol]))
    }
    expect(across).toBeGreaterThan(0.8)
    expect(up).toBeGreaterThan(0.8)
    expect(Math.abs(across - up) / Math.max(across, up)).toBeLessThanOrEqual(0.2)
  })
})
