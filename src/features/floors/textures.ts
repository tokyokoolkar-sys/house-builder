// The floor kinds' textures. Each is the kind's neutral pattern (finishes/patterns), so the floor's colour
// tints it; with the kind's own colour it looks as the v1-v5 floors did. Built on first use.
import type { Texture } from 'three'
import { NATURAL, resolveColor } from '../../core/finishes'
import type { FloorFinishKind } from '../../core/types'
import { patternCanvas, finishTexture } from '../finishes/textures'

const THUMB = 96
const thumbnails = new Map<FloorFinishKind, string>()

/** The kind's texture, UVs in metres. Always one: every floor kind has a pattern. */
export const floorTexture = (material: FloorFinishKind): Texture => finishTexture('floor', material)!

/** A small preview of the kind as it looks untinted: its pattern in its own colour, for the material swatches. */
export function floorThumbnail(material: FloorFinishKind): string {
  let url = thumbnails.get(material)
  if (url === undefined) {
    const source = patternCanvas('floor', material)
    if (!source) return ''
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = THUMB
    const g = canvas.getContext('2d')!
    g.drawImage(source, 0, 0, THUMB, THUMB)
    g.globalCompositeOperation = 'multiply'
    g.fillStyle = resolveColor(NATURAL.floor[material])
    g.fillRect(0, 0, THUMB, THUMB)
    url = canvas.toDataURL('image/png')
    thumbnails.set(material, url)
  }
  return url
}
