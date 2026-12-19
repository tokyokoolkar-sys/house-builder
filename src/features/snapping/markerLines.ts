// The lines the snap marker draws for a catch (SPEC v11 Q4, v42 S5). Pure, so it can be tested.
import type { Vec2 } from '../../core/types'
import { polyline, type Curve } from '../walls/arc'
import type { SnapHit, SnapMark } from './objectSnap'

/** how far a guide is drawn either side of the catch, in metres */
const GUIDE_REACH = 6
/** a face's or an edge's bar runs this many marker sizes either side of the catch */
const BAR = 3

export interface MarkerLine {
  points: Vec2[]
  dashed: boolean
}

const tidy = (p: Vec2): Vec2 => ({ x: Math.round(p.x * 1e9) / 1e9 + 0, z: Math.round(p.z * 1e9) / 1e9 + 0 })

/** One line or curve of a catch at `at`, drawn as its kind says. */
function drawn(at: Vec2, mark: SnapMark, size: number, line?: [Vec2, Vec2], curve?: Curve): MarkerLine | null {
  if (curve) return { points: polyline(curve).map(tidy), dashed: mark === 'edge' }
  if (!line) return null
  // A wall's line: the whole wall, so it reads as the wall caught.
  if (mark === 'line') return { points: [line[0], line[1]], dashed: false }
  const [a, b] = line
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const d = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const reach = mark === 'guide' ? GUIDE_REACH : size * BAR
  return {
    points: [tidy({ x: at.x - d.x * reach, z: at.z - d.z * reach }), tidy({ x: at.x + d.x * reach, z: at.z + d.z * reach })],
    dashed: mark === 'guide' || mark === 'edge',
  }
}

/**
 * What the marker draws along a catch, `size` metres being the marker's own size: the wall's whole line, solid; a
 * short bar along a face; a short dashed bar along a part's edge; a long dashed guide; an arc along its curve. Where
 * two lines cross, both. Points (ends, corners, midpoints) draw no line.
 */
export function markerLines(hit: SnapHit, size: number): MarkerLine[] {
  const main = drawn(hit.at, hit.mark, size, hit.line, hit.curve)
  const cross = hit.cross || hit.crossCurve ? drawn(hit.at, hit.crossMark ?? hit.mark, size, hit.cross, hit.crossCurve) : null
  return [main, cross].filter((line): line is MarkerLine => line !== null)
}
