// Normal maps for the New look (SPEC v21 rule B1): each patterned kind's normal map is made in code from its own
// pattern, with the pattern's luminance taken as height. Tangent space, OpenGL convention (+Y up), which is what
// three's normal maps expect.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Texture } from 'three'
import type { FinishFamily } from '../../core/finishes'
import { patternFor } from './patterns'
import { newSurface } from './newLook'
import { patternCanvas, repeatFor } from './textures'

const wrap = (i: number, size: number) => ((i % size) + size) % size

/**
 * Turns a height field into a normal map. `lum` is size x size heights from 0 to 1, row 0 at the bottom of the
 * texture (v = 0), so a row index going up is +v. The slope comes from a Sobel filter that wraps at the edges, so
 * the map tiles. `strength` scales the slope. Output is RGBA bytes: flat ground is (128, 128, 255).
 */
export function heightToNormals(lum: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4)
  const at = (x: number, y: number) => lum[wrap(y, size) * size + wrap(x, size)]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // How the height rises across x and across y, averaged over three rows or columns.
      const slopeX =
        (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8
      const slopeY =
        (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8
      // A surface that rises toward +x faces back toward -x, so the normal is (-slope x, -slope y, 1), normalised.
      const nx = -slopeX * strength
      const ny = -slopeY * strength
      const length = Math.hypot(nx, ny, 1)
      const i = (y * size + x) * 4
      out[i] = Math.round(((nx / length) * 0.5 + 0.5) * 255)
      out[i + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255)
      out[i + 2] = Math.round((0.5 / length + 0.5) * 255)
      out[i + 3] = 255
    }
  }
  return out
}

const normals = new Map<string, Texture>()
/** what a kind's normal map is outside a browser (the node tests): there is no canvas to read */
let blank: Texture | null = null

/**
 * The kind's normal map at this scale, or null when it is drawn plain. Made once, from the pattern's own canvas, and
 * shared like `finishTexture`; it repeats as the colour map does. Outside a browser it is one blank texture.
 */
export function finishNormalMap(family: FinishFamily, kind: string, unit = 1): Texture | null {
  const pattern = patternFor(family, kind)
  if (!pattern) return null
  const key = `${family}:${kind}:${unit}`
  let texture = normals.get(key)
  if (!texture) {
    const canvas = patternCanvas(family, kind)
    if (!canvas) return (blank ??= new Texture())
    const size = pattern.size
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, size, size)
    // The colour map is flipped (a canvas's top row is v = 1), so heights are read from the bottom row up.
    const lum = new Float32Array(size * size)
    for (let row = 0; row < size; row++) {
      const canvasRow = size - 1 - row
      for (let col = 0; col < size; col++) {
        const p = (canvasRow * size + col) * 4
        lum[row * size + col] = (data[p] + data[p + 1] + data[p + 2]) / (3 * 255)
      }
    }
    texture = new DataTexture(heightToNormals(lum, size, newSurface(family, kind).strength), size, size)
    texture.wrapS = texture.wrapT = RepeatWrapping
    const repeat = repeatFor(pattern, unit)
    texture.repeat.set(repeat, repeat)
    // Filtered and mipmapped, as the photo normal maps are (v31 fix 3). A DataTexture is Nearest/Nearest by default,
    // which WebGPU reads unfiltered (textureLoad, no sampler); the photo map is sampled (textureSample, a sampler).
    // The photo swaps into this slot without a rebuild (SPEC v31 rule 5), so a pipeline compiled across the swap took
    // its code from one and its bindings from the other, failed, and was never retried: the surface went undrawn.
    texture.magFilter = LinearFilter
    texture.minFilter = LinearMipmapLinearFilter
    texture.generateMipmaps = true
    texture.anisotropy = 8
    texture.colorSpace = NoColorSpace
    texture.needsUpdate = true
    normals.set(key, texture)
  }
  return texture
}
