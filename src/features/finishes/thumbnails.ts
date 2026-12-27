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
    // v55: kept where it can be read at once. On the card, reading it back would wait for all that is being drawn there.
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    g.imageSmoothingQuality = 'high'
    g.drawImage(source, 0, 0, THUMB, THUMB)
    url = canvas.toDataURL('image/png')
    cache.set(key, url)
  }
  return url
}

/** A page that always draws, and is late with it, never has nothing to do: what waits is done by then all the same. */
const IDLE_WAIT_MS = 500

/** Runs `work` when the page has nothing else to do, or after IDLE_WAIT_MS; hands back how to call it off. */
function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback !== 'function') {
    const timer = setTimeout(work, 50)
    return () => clearTimeout(timer)
  }
  const waiting = requestIdleCallback(work, { timeout: IDLE_WAIT_MS })
  return () => cancelIdleCallback(waiting)
}

/**
 * v55 (SPEC v55 rule 44): makes the tiles a picker will show before it is opened, a little each time the page has nothing else to
 * do, or half a second after the last at the latest: a tile's pattern in one go, its picture in the next. Hands back how to stop;
 * what is not made then is made by the picker.
 */
export function makeThumbnailsAhead(tiles: readonly (readonly [FinishFamily, string])[]): () => void {
  const goes = tiles
    .filter(([family, kind]) => !isPlain(family, kind) && !cache.has(`${family}:${kind}`))
    .flatMap(([family, kind]) => [() => void patternCanvas(family, kind), () => void finishThumbnail(family, kind)])
  let stop = () => {}
  const next = () => {
    const go = goes.shift()
    if (go) stop = whenIdle(() => (go(), next()))
  }
  next()
  return () => stop()
}
