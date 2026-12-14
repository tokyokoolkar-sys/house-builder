import { BoxGeometry, Color, DataTexture, Float32BufferAttribute, MeshStandardMaterial, NoColorSpace, SRGBColorSpace } from 'three'
import { describe, expect, it } from 'vitest'
import { meanOfPixels, srgbToLinear, surfaceAlbedo, textureMean, vertexColourMean } from './albedo'

function dataTexture(pixels: number[][], colorSpace: string) {
  const data = new Uint8Array(pixels.flat())
  const texture = new DataTexture(data, pixels.length, 1)
  texture.colorSpace = colorSpace
  return texture
}

describe('albedo means', () => {
  it('converts sRGB per pixel before the mean', () => {
    expect(srgbToLinear(0)).toBe(0)
    expect(srgbToLinear(1)).toBeCloseTo(1, 6)
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3)
    // black and white average to half the light, not to the colour encoded as 128
    const [r] = meanOfPixels([0, 0, 0, 255, 255, 255, 255, 255], 4, 1 / 255, true)
    expect(r).toBeCloseTo(0.5, 6)
  })

  it('reads a DataTexture, linear or sRGB, and caches by uuid and version', () => {
    const linear = dataTexture([[255, 0, 0, 255], [0, 0, 255, 255]], NoColorSpace)
    expect(textureMean(linear)).toEqual([0.5, 0, 0.5])
    const srgb = dataTexture([[128, 128, 128, 255]], SRGBColorSpace)
    expect(textureMean(srgb)![0]).toBeCloseTo(srgbToLinear(128 / 255), 6)
    ;(srgb.image.data as Uint8Array).fill(255)
    expect(textureMean(srgb)![0]).toBeCloseTo(srgbToLinear(128 / 255), 6)
    srgb.needsUpdate = true
    expect(textureMean(srgb)![0]).toBeCloseTo(1, 6)
  })

  it('gives null for a picture not loaded yet, and the colour alone then', () => {
    const material = new MeshStandardMaterial({ color: 0xffffff })
    material.map = new DataTexture(null, 0, 0)
    ;(material.map as { image: unknown }).image = undefined
    expect(textureMean(material.map)).toBeNull()
    const albedo = surfaceAlbedo(material, new BoxGeometry(), new Color())
    expect(albedo.toArray()).toEqual([1, 1, 1])
  })

  it('prefers the exact mean a texture carries (userData.meanLinear), and ignores one that is not three numbers', () => {
    const texture = dataTexture([[255, 255, 255, 255]], SRGBColorSpace)
    texture.userData.meanLinear = [0.2, 0.3, 0.4]
    expect(textureMean(texture)).toEqual([0.2, 0.3, 0.4])
    const material = new MeshStandardMaterial()
    material.color.setRGB(0.5, 1, 2)
    material.map = texture
    const albedo = surfaceAlbedo(material, new BoxGeometry(), new Color())
    expect(albedo.r).toBeCloseTo(0.1, 6)
    expect(albedo.g).toBeCloseTo(0.3, 6)
    expect(albedo.b).toBeCloseTo(0.8, 6)
    for (const bad of [[0.2, 0.3], [0.2, Number.NaN, 0.4], 'grey', null]) {
      const other = dataTexture([[255, 255, 255, 255]], SRGBColorSpace)
      other.userData.meanLinear = bad
      expect(textureMean(other)![0]).toBeCloseTo(1, 6)
    }
  })

  it('multiplies the colour, the picture and the vertex colours', () => {
    const geometry = new BoxGeometry()
    const count = geometry.attributes.position.count
    geometry.setAttribute('color', new Float32BufferAttribute(new Array(count).fill([0.5, 1, 0.25]).flat(), 3))
    expect(vertexColourMean(geometry)).toEqual([0.5, 1, 0.25])
    const material = new MeshStandardMaterial({ vertexColors: true })
    material.color.setRGB(0.5, 0.5, 0.5)
    material.map = dataTexture([[255, 255, 0, 255]], NoColorSpace)
    const albedo = surfaceAlbedo(material, geometry, new Color())
    expect(albedo.r).toBeCloseTo(0.25, 6)
    expect(albedo.g).toBeCloseTo(0.5, 6)
    expect(albedo.b).toBeCloseTo(0, 6)
  })
})
