// The maths of dragging one edge of an opening. Pure, so the handles only report where the pointer is.
import { OPENING_SIZE_STEP } from '../../core/constants'
import type { OpeningFill, OpeningSpec } from '../../core/types'
import { rounded } from './spec'

/** 'start' and 'end' are the edges nearer wall.a and wall.b: left and right in the opening's own frame. */
export type Edge = 'start' | 'end' | 'top' | 'bottom'

/** An opening's size and place along its wall. */
export interface Placed {
  spec: OpeningSpec
  offset: number
}

/** A door stands on the floor, so it has no bottom edge to drag. */
export function resizeEdges(fill: OpeningFill): Edge[] {
  return fill === 'door' || fill === 'doubleDoor' ? ['start', 'end', 'top'] : ['start', 'end', 'top', 'bottom']
}

const snapped = (metres: number) => rounded(Math.round(metres / OPENING_SIZE_STEP) * OPENING_SIZE_STEP)

/** A dragged edge stops a step short of its opposite, so the hole never turns inside out. */
const atLeastStep = (metres: number) => rounded(Math.max(OPENING_SIZE_STEP, metres))

/**
 * The opening with one edge moved to `at`, snapped: metres along the wall for
 * 'start' and 'end', a height for 'top' and 'bottom'. The opposite edge stays
 * where it is. The result may break a rule; specProblem says so.
 */
export function resized({ spec, offset }: Placed, edge: Edge, at: number): Placed {
  const to = snapped(at)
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
