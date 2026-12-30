// v29 DDGI (SPEC v29 rule 2): where the probes stand. A world-aligned grid over the house and a metre round it, from
// the ground to half a metre above the top, half a metre apart (v35, the user's choice; v29: a metre), capped so the
// atlases and the rays stay bounded: a bigger house's grid grows in 1.25 steps until it fits.
import { Box3, Vector3 } from 'three'
import { DEFAULT_LOT } from '../../core/lot'
import type { Lot } from '../../core/types'
import { MAX_PROBES } from './ddgiKernels'

export interface ProbeLayout {
  /** the first probe (lowest x, y, z) */
  origin: Vector3
  /** the distance between neighbouring probes on each axis */
  spacing: Vector3
  /** probes along x, y and z */
  counts: [number, number, number]
}

/** the grid reaches this far past the house on x and z (metres) */
export const PROBE_MARGIN = 1
/** and this far above its top */
export const PROBE_HEADROOM = 0.5
/** the spacing to start from, and the step it grows by while there are too many probes */
const START_SPACING = 0.5
const GROWTH = 1.25
const MIN_PER_AXIS = 2

/** An empty lot still gets a small grid: a box round the centre, as the sun's shadow fit uses. */
const EMPTY = new Box3(new Vector3(0, 0, 0), new Vector3(0, 3, 0))

/** how far a grid moves aside that has a probe on the lawn's seam (metres), and how near counts as on it */
const ASIDE = 0.002
const ON_SEAM = 1e-4

/**
 * v57: whether a probe stands on the edge between the two triangles of the lawn, from the lot's corner on the left in front to the one on
 * the right behind. The lowest probes stand at the lawn's own height, and there a ray may count as beside both triangles: it slips through
 * and brings the soil's colour back, a brown spot in the grass at every such probe.
 */
function onSeam(min: Vector3, spacing: Vector3, [across, , deep]: readonly [number, number, number], { w, d }: Lot): boolean {
  for (let i = 0; i < across; i++) {
    const seam = (-(min.x + i * spacing.x) * d) / w
    const k = Math.round((seam - min.z) / spacing.z)
    if (k >= 0 && k < deep && Math.abs(min.z + k * spacing.z - seam) < ON_SEAM) return true
  }
  return false
}

/**
 * The probe grid for these bounds. The spacing starts at a metre and grows by GROWTH, the same on every axis, until
 * the grid has at most maxProbes; each axis then spreads its probes evenly from end to end, so the first and last
 * probes stand on the grown bounds and the spacing on an axis is never more than the grown step.
 */
export function probeLayout(bounds: Box3, maxProbes = MAX_PROBES, lot: Lot = DEFAULT_LOT): ProbeLayout {
  const box = bounds.isEmpty() ? EMPTY : bounds
  const min = new Vector3(box.min.x - PROBE_MARGIN, 0, box.min.z - PROBE_MARGIN)
  const max = new Vector3(box.max.x + PROBE_MARGIN, Math.max(box.max.y, 0) + PROBE_HEADROOM, box.max.z + PROBE_MARGIN)
  const extent = max.clone().sub(min)
  const along = (length: number, step: number) => Math.max(MIN_PER_AXIS, Math.ceil(length / step - 1e-9) + 1)
  let step = START_SPACING
  let counts: [number, number, number] = [along(extent.x, step), along(extent.y, step), along(extent.z, step)]
  // At least two per axis means at least 8 probes: a cap below that cannot be met, so the loop stops there.
  while (counts[0] * counts[1] * counts[2] > Math.max(maxProbes, 8)) {
    step *= GROWTH
    counts = [along(extent.x, step), along(extent.y, step), along(extent.z, step)]
  }
  const spacing = new Vector3(extent.x / (counts[0] - 1), extent.y / (counts[1] - 1), extent.z / (counts[2] - 1))
  // Aside, another of them may stand on it.
  for (let i = 0; i < 50 && onSeam(min, spacing, counts, lot); i++) min.x += ASIDE
  return { origin: min, spacing, counts }
}

/** Two layouts that put the probes in the same places (on another they keep their light only after a small move, DDGISystem.carries). */
export function sameLayout(a: ProbeLayout, b: ProbeLayout): boolean {
  return (
    a.counts[0] === b.counts[0] &&
    a.counts[1] === b.counts[1] &&
    a.counts[2] === b.counts[2] &&
    a.origin.distanceTo(b.origin) < 1e-4 &&
    a.spacing.distanceTo(b.spacing) < 1e-4
  )
}
