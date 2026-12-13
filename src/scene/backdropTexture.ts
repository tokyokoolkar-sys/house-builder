import type { CanvasTexture } from 'three'
import { radialTexture } from './textures'

let texture: CanvasTexture | null = null

/**
 * The backdrop's one texture: made on first use and kept, so a mount never makes another. R3F does not dispose a
 * background it is given, so a texture made per mount would leak one each time the look changes.
 */
export function backdropTexture(): CanvasTexture {
  texture ??= radialTexture('#fbf3e4', '#e3cdac')
  return texture
}
