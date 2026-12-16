import { RepeatWrapping } from 'three'
import { describe, expect, it } from 'vitest'
import { holeRadius, holesTexture, holeTile, MESH_PITCH, meshTexture, meshTile, openBin, openRatio, TILE } from './patternTextures'

describe('a panel’s holes (SPEC v36 rule 7)', () => {
  for (const shape of ['round', 'square'] as const) {
    for (const open of [0.05, 0.1, 0.3, 0.5, 0.65, 0.8]) {
      it(`${shape} holes at ${open} leave that share open, within 2%`, () => {
        expect(Math.abs(openRatio(holeTile(shape, open)) - open)).toBeLessThanOrEqual(0.02 * open)
      })
    }
  }

  it('a round hole past π/4 runs into the tile’s edges to reach its share', () => {
    expect(holeRadius(0.3)).toBeCloseTo(Math.sqrt(0.3 / Math.PI), 9)
    expect(holeRadius(0.8)).toBeGreaterThan(0.5)
  })

  it('every tile is solid at its corners, where a sheet’s edges take their coordinates', () => {
    for (const data of [holeTile('round', 0.8), holeTile('square', 0.8), meshTile()]) {
      for (const [i, j] of [[0, 0], [TILE - 1, 0], [0, TILE - 1], [TILE - 1, TILE - 1]]) expect(data[(j * TILE + i) * 4 + 1]).toBe(255)
    }
  })

  it('the open rule’s ratio is drawn at its step, within its limits', () => {
    expect(openBin(0.33)).toBe(0.35)
    expect(openBin(0.31)).toBe(0.3)
    expect(openBin(0.95)).toBe(0.8)
    expect(openBin(-1)).toBe(0)
    expect(openBin(Number.NaN)).toBe(0)
  })

  it('a texture repeats once per pitch (coordinates are metres), shared by its shape, pitch and bin', () => {
    const texture = holesTexture('round', 0.04, 0.3)
    expect(texture.repeat.toArray()).toEqual([25, 25])
    expect(texture.wrapS).toBe(RepeatWrapping)
    expect(holesTexture('round', 0.04, 0.31)).toBe(texture)
    expect(holesTexture('round', 0.04, 0.4)).not.toBe(texture)
    expect(holesTexture('square', 0.04, 0.3)).not.toBe(texture)
  })
})

describe('a mesh part’s weave', () => {
  it('is open 0.5, within 2%, a thread every MESH_PITCH', () => {
    expect(Math.abs(openRatio(meshTile()) - 0.5)).toBeLessThanOrEqual(0.01)
    expect(meshTexture().repeat.x).toBeCloseTo(1 / MESH_PITCH, 9)
    expect(meshTexture()).toBe(meshTexture())
  })
})
