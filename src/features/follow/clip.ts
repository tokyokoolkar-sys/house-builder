// v49: polygon-clipping, kept from throwing on the near-misses floating point leaves (two points a hair apart, "Unable
// to complete output ring"): what it cannot clip as given it clips again with every point on a fine grid. Shapes it
// clips as given come out exactly as before.
import polygonClipping, { type Geom, type MultiPolygon } from 'polygon-clipping'

/** The grids tried after the exact clip, points per metre: a nanometre, then a tenth of a micrometre. */
const GRIDS = [1e9, 1e7] as const

type Nested = number | readonly Nested[]

const onGrid = (value: Nested, per: number): Nested =>
  typeof value === 'number' ? Math.round(value * per) / per + 0 : value.map((item) => onGrid(item, per))

/** The union or difference of the shapes; it throws only when no grid lets it through. */
export function clipped(op: 'union' | 'difference', subject: Geom, ...clips: Geom[]): MultiPolygon {
  try {
    return polygonClipping[op](subject, ...clips)
  } catch (error) {
    for (const per of GRIDS) {
      try {
        return polygonClipping[op](onGrid(subject, per) as Geom, ...clips.map((clip) => onGrid(clip, per) as Geom))
      } catch {
        // the next grid
      }
    }
    throw error
  }
}
