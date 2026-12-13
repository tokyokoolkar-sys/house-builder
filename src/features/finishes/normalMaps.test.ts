// Normal maps for the New look (SPEC v21 rule B1): the height-to-normal filter, and one shared map per kind.
import { DataTexture, NoColorSpace, RepeatWrapping, Texture } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubCanvas } from './canvasStub'
import { finishNormalMap, heightToNormals } from './normalMaps'

afterEach(() => vi.unstubAllGlobals())

const SIZE = 8

/** A height field from a function of (x, y), as heightToNormals reads it. */
function field(height: (x: number, y: number) => number): Float32Array {
  const lum = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) lum[y * SIZE + x] = height(x, y)
  return lum
}

/** The RGB of one texel of heightToNormals' output. */
function texel(out: Uint8Array, x: number, y: number): number[] {
  const i = (y * SIZE + x) * 4
  return [out[i], out[i + 1], out[i + 2]]
}

describe('heightToNormals', () => {
  it('a flat field points straight up everywhere, (128, 128, 255)', () => {
    const out = heightToNormals(field(() => 0.4), SIZE, 1)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) expect(texel(out, x, y)).toEqual([128, 128, 255])
  })

  it('a slope that rises toward +x tilts the normal toward -x (a surface faces back down its slope)', () => {
    const out = heightToNormals(field((x) => x / SIZE), SIZE, 1)
    const [r, g, b] = texel(out, 3, 3)
    expect(r).toBeLessThan(128)
    expect(g).toBe(128)
    expect(b).toBeGreaterThan(128)
  })

  it('a slope that rises toward +v (up the texture) tilts the normal toward -y, so green reads below 128', () => {
    const out = heightToNormals(field((_, y) => y / SIZE), SIZE, 1)
    const [r, g] = texel(out, 3, 3)
    expect(r).toBe(128)
    expect(g).toBeLessThan(128)
  })

  it('a stronger filter tilts further', () => {
    const ramp = field((x) => x / SIZE)
    expect(texel(heightToNormals(ramp, SIZE, 2), 3, 3)[0]).toBeLessThan(texel(heightToNormals(ramp, SIZE, 1), 3, 3)[0])
  })

  it('wraps across the tile edge: the first column sees the last, and the bottom row sees the top', () => {
    // A spike in the last column and the top row: the first column slopes down from it toward +x, and the
    // bottom row slopes down from it toward +y.
    const out = heightToNormals(field((x, y) => (x === SIZE - 1 || y === SIZE - 1 ? 1 : 0)), SIZE, 1)
    expect(texel(out, 0, 3)[0]).toBeGreaterThan(128)
    expect(texel(out, 3, 0)[1]).toBeGreaterThan(128)
    // The spike's own column has the same height on both sides, so it is flat across x.
    expect(texel(out, SIZE - 1, 3)[0]).toBe(128)
  })
})

describe('finishNormalMap', () => {
  it('is one blank texture outside a browser, and null for a plain kind', () => {
    const blank = finishNormalMap('wall', 'concrete', 7)
    expect(blank).toBeInstanceOf(Texture)
    expect(finishNormalMap('wall', 'wood', 7)).toBe(blank)
    expect(finishNormalMap('wall', 'plaster')).toBeNull()
    expect(finishNormalMap('trim', 'painted')).toBeNull()
  })

  it('is made once per kind and scale, and repeats as the colour map does', () => {
    stubCanvas()
    const brick = finishNormalMap('wall', 'brick')!
    expect(finishNormalMap('wall', 'brick')).toBe(brick)
    expect(brick).toBeInstanceOf(DataTexture)
    expect(brick.colorSpace).toBe(NoColorSpace)
    expect(brick.wrapS).toBe(RepeatWrapping)
    expect(brick.generateMipmaps).toBe(true)
    expect(brick.anisotropy).toBe(8)
    expect(brick.repeat.x).toBe(1)
    // A herringbone repeats every 0.4 m, and a gable's shingles at half a metre a UV unit.
    expect(finishNormalMap('floor', 'herringbone')!.repeat.x).toBeCloseTo(2.5)
    expect(finishNormalMap('roof', 'shingle', 0.5)!.repeat.x).toBe(1)
    expect(finishNormalMap('roof', 'shingle', 1)!.repeat.x).toBe(2)
    expect(finishNormalMap('roof', 'shingle', 1)).not.toBe(finishNormalMap('roof', 'shingle', 0.5))
  })
})
