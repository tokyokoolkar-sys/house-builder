import { describe, expect, it } from 'vitest'
import { LOT_DEFAULT } from '../../core/constants'
import { referenceHouses } from '../../dev/referenceHouses'
import { groundPieces, holedGeometry, PIT_FLOOR_GAP, pitsOf, type Pit } from './groundPits'

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

const square = (x0: number, z0: number, x1: number, z1: number) => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

/** A 2 m pit at the lot's middle, going down to `depth`. */
const pit = (depth: number): Pit => ({ outline: square(-1, -1, 1, 1), depth })

describe('pitsOf', () => {
  it('finds the sunken floor of the split house, flushed to its outline, with its depth', () => {
    const pits = pitsOf(referenceHouses()['split-house'])
    expect(pits).toHaveLength(1)
    expect(pits[0].depth).toBe(-0.4)
    expect(pits[0].outline.length).toBeGreaterThanOrEqual(4)
  })

  it('finds nothing in a house without sunken floors', () => {
    expect(pitsOf(referenceHouses().cottage)).toEqual([])
  })
})

describe('groundPieces', () => {
  it('leaves a band whole when no pit reaches it', () => {
    const [piece] = groundPieces(-0.22, -0.5, [])
    expect(piece).toEqual({ top: -0.22, bottom: -0.5, holes: [] })
  })

  it('gives the grass band the hole of a pit that is deeper than the band', () => {
    const pieces = groundPieces(0, -0.22, [pit(-0.4)])
    expect(pieces).toHaveLength(1)
    expect(pieces[0].holes).toHaveLength(1)
  })

  it('splits a band at the depth of a pit that ends inside it: only the part above the depth has the hole', () => {
    const pieces = groundPieces(-0.22, -0.5, [pit(-0.4)])
    expect(pieces).toHaveLength(2)
    const cut = -0.4 - PIT_FLOOR_GAP
    expect(pieces[0]).toMatchObject({ top: -0.22, bottom: cut })
    expect(pieces[0].holes).toHaveLength(1)
    expect(pieces[1]).toMatchObject({ top: cut, bottom: -0.5, holes: [] })
  })

  it('leaves the ground below a pit whole', () => {
    const pieces = groundPieces(-0.84, -1.2, [pit(-0.4)])
    expect(pieces.every((piece) => piece.holes.length === 0)).toBe(true)
  })
})

describe('holedGeometry', () => {
  it('has its top face with the pit taken out of the lot', () => {
    const [piece] = groundPieces(0, -0.22, [pit(-0.4)])
    const positions = holedGeometry(piece, LOT24).getAttribute('position').array as Float32Array
    // Top faces lie at y = 0: their area in x, z, half the sum of each triangle's cross product.
    let area = 0
    for (let i = 0; i < positions.length; i += 9) {
      if (positions[i + 1] !== 0 || positions[i + 4] !== 0 || positions[i + 7] !== 0) continue
      const [ax, az, bx, bz, cx, cz] = [positions[i], positions[i + 2], positions[i + 3], positions[i + 5], positions[i + 6], positions[i + 8]]
      area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2
    }
    const lot = LOT_DEFAULT * LOT_DEFAULT
    // The pit is 2 m square, plus the 2 mm of wall gap all round.
    expect(area).toBeGreaterThan(lot - 4.02)
    expect(area).toBeLessThan(lot - 3.9)
  })

  it('has a uv for every corner, across the lot', () => {
    const [piece] = groundPieces(-0.22, -0.5, [pit(-0.4)])
    const geometry = holedGeometry(piece, LOT24)
    const count = geometry.getAttribute('position').count
    expect(geometry.getAttribute('uv').count).toBe(count)
    const uv = geometry.getAttribute('uv').array as Float32Array
    for (const value of uv) {
      expect(value).toBeGreaterThanOrEqual(-1e-6)
      expect(value).toBeLessThanOrEqual(1 + 1e-6)
    }
  })
})
