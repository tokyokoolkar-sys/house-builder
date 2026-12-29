// The maths of dragging one edge of an opening. Pure, so the handles only report where the pointer is.
import { OPENING_SIZE_STEP } from '../../core/constants'
import { FREE_STEP, snapsOff } from '../../core/noSnap'
import type { OpeningDepth, OpeningFill, OpeningSpec } from '../../core/types'
import { archRise, openingShape } from '../../core/openingShape'
import { rounded } from './spec'

/** 'start' and 'end' are the edges nearer wall.a and wall.b: left and right in the opening's own frame. */
export type Edge = 'start' | 'end' | 'top' | 'bottom'

/** An opening's size and place along its wall. */
export interface Placed {
  spec: OpeningSpec
  /** v44: in its wall's frame, past its ends where a side was dragged onto the walls it runs on into */
  offset: number
  /** v44 (SPEC v44 E3): the depth side a corner snap gave it, to join the window there; absent: as it is */
  depth?: OpeningDepth
}

/** A door stands on the floor, so it has no bottom edge to drag. */
export function resizeEdges(fill: OpeningFill): Edge[] {
  return fill === 'door' || fill === 'doubleDoor' ? ['start', 'end', 'top'] : ['start', 'end', 'top', 'bottom']
}

/** v56 (SPEC v56 rule 11): to the centimetre with Alt held */
const snapped = (metres: number) => {
  const step = snapsOff() ? FREE_STEP : OPENING_SIZE_STEP
  return rounded(Math.round(metres / step) * step)
}

/** A dragged edge stops a step short of its opposite, so the hole never turns inside out. */
const atLeastStep = (metres: number) => rounded(Math.max(OPENING_SIZE_STEP, metres))

/**
 * The opening with one edge moved to `at`, snapped: metres along the wall for
 * 'start' and 'end', a height for 'top' and 'bottom'. The opposite edge stays
 * where it is. The result may break a rule; specProblem says so.
 */
export function resized(placed: Placed, edge: Edge, at: number, wallLength?: number): Placed {
  const next = resizedEdge(placed, edge, at, wallLength)
  return { ...next, spec: fitShape(placed.spec, next.spec, edge) }
}

/**
 * v16: a round opening's handles change its diameter (SPEC v16 rule 5): a side handle takes the height with the
 * width, the sill kept; the top or bottom one the width with the height, the centre along the wall kept. An arch's
 * rise is pulled back into its limits.
 */
export function fitShape(before: OpeningSpec, spec: OpeningSpec, edge: Edge): OpeningSpec {
  const shape = openingShape(spec)
  if (shape === 'arch') return { ...spec, rise: rounded(archRise(spec)) }
  if (shape !== 'round') return spec
  const diameter = edge === 'start' || edge === 'end' ? spec.width : spec.height
  // The bottom handle keeps the top where it is.
  const sill = edge === 'bottom' ? rounded(before.sill + before.height - diameter) : spec.sill
  return { ...spec, width: diameter, height: diameter, sill }
}

/** v57 (SPEC v57 rule 14): the opening `width` wide, as typed at one of its sides: that side goes there and the other stays. */
export function widened({ spec, offset }: Placed, edge: 'start' | 'end', width: number): Placed {
  const by = ((edge === 'end' ? 1 : -1) * (width - spec.width)) / 2
  return { spec: fitShape(spec, { ...spec, width }, edge), offset: rounded(offset + by) }
}

function resizedEdge({ spec, offset }: Placed, edge: Edge, at: number, wallLength?: number): Placed {
  // v16: a side edge near the wall's end lands on it, so a window can reach a corner end (SPEC v16 rule 11).
  const toEnd = wallLength !== undefined && edge === 'end' && Math.abs(at - wallLength) < OPENING_SIZE_STEP / 2
  const toStart = edge === 'start' && Math.abs(at) < OPENING_SIZE_STEP / 2
  const to = toEnd ? wallLength : toStart ? 0 : snapped(at)
  switch (edge) {
    case 'start': {
      const end = offset + spec.width / 2
      const width = atLeastStep(end - to)
      return { spec: { ...spec, width }, offset: rounded(end - width / 2) }
    }
    case 'end': {
      const start = offset - spec.width / 2
      const width = atLeastStep(to - start)
      return { spec: { ...spec, width }, offset: rounded(start + width / 2) }
    }
    case 'top':
      return { spec: { ...spec, height: atLeastStep(to - spec.sill) }, offset }
    case 'bottom': {
      const top = spec.sill + spec.height
      const height = atLeastStep(top - to)
      return { spec: { ...spec, sill: rounded(top - height), height }, offset }
    }
  }
}
