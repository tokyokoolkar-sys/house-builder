// The small textured tiles the finish cards show. Owned by the finishes renderer: each is the kind's
// pattern drawn in neutral greys on white, so a card can tint it with any colour (CSS multiply).
import type { FinishFamily } from '../../core/finishes'
import { isPlain } from './patterns'
import { patternCanvas } from './textures'

const THUMB = 64
const cache = new Map<string, string>()

/**
 * A data URL of a square tile of this kind's pattern, neutral grey on white; '' for a plain kind
 * (plaster, painted, membrane show the colour alone) and wherever there is no canvas to draw on.
 */
export function finishThumbnail(family: FinishFamily, kind: string): string {
  if (isPlain(family, kind)) return ''
  const key = `${family}:${kind}`
  let url = cache.get(key)
  if (url === undefined) {
    const source = patternCanvas(family, kind)
    if (!source) return ''
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = THUMB
    const g = canvas.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(source, 0, 0, THUMB, THUMB)
    url = canvas.toDataURL('image/png')
    cache.set(key, url)
  }
  return url
}
