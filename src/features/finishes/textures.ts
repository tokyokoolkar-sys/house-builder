// Canvas textures for the finish patterns: one canvas per kind, one texture per kind and surface scale,
// all made on first use, so importing this file touches no DOM.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture } from 'three'
import type { FinishFamily } from '../../core/finishes'
import { patternFor, type Pattern } from './patterns'

const canvases = new Map<string, HTMLCanvasElement>()
const textures = new Map<string, Texture>()
/** what a kind's texture is outside a browser (the node tests): there is no canvas to paint on */
let blank: Texture | null = null

/** The kind's neutral pattern on a canvas of its own, or null when it has none or there is no DOM. */
export function patternCanvas(family: FinishFamily, kind: string): HTMLCanvasElement | null {
  const pattern = patternFor(family, kind)
  if (!pattern || typeof document === 'undefined') return null
  const key = `${family}:${kind}`
  let canvas = canvases.get(key)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = pattern.size
    // Read back once to normalise some floors, so ask for a canvas that is fast at that.
    pattern.draw(canvas.getContext('2d', { willReadFrequently: true })!, pattern.size)
    canvases.set(key, canvas)
  }
  return canvas
}

export function repeatFor(pattern: Pattern, unit: number): number {
  return unit / pattern.tile
}

/**
 * The kind's texture, null when it is drawn plain. `unit` is the metres one UV unit covers on the surface
 * it goes on: 1 for walls, floors and flat roofs (UVs in metres), a gable's SHINGLE_TILE for its slopes.
 * The same texture object comes back for the same arguments.
 */
export function finishTexture(family: FinishFamily, kind: string, unit = 1): Texture | null {
  const pattern = patternFor(family, kind)
  if (!pattern) return null
  const key = `${family}:${kind}:${unit}`
  let texture = textures.get(key)
  if (!texture) {
    const canvas = patternCanvas(family, kind)
    if (!canvas) return (blank ??= new Texture())
    texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(repeatFor(pattern, unit), repeatFor(pattern, unit))
    texture.anisotropy = 8
    textures.set(key, texture)
  }
  return texture
}
