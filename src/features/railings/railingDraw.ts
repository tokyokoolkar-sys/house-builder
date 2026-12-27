// What the Railing tool's one hand does (SPEC v55 rule 48): along a whole edge, one straight piece, or point by point. There are
// no modes, so where the press lands and whether it moves say which. Pure.
import type { Vec2 } from '../../core/types'
import type { EdgeCandidate } from './railingEdges'

/** A press not yet let go, made before any point was set. */
export interface RailingPress {
  /** where it landed, caught as a point is */
  from: Vec2
  /** the edge that was lit under it */
  edge: EdgeCandidate | null
  /** the pointer has left the click's slop */
  dragged: boolean
}

/** What letting go lays. A piece begun on an edge stands where the edge does. */
export type Laid =
  | { lay: 'edge'; edge: EdgeCandidate }
  | { lay: 'piece'; nodes: [Vec2, Vec2]; edge: EdgeCandidate | null }
  | { lay: 'point'; at: Vec2 }

/** a shorter piece is a hand that came back to where it pressed */
const PIECE_MIN = 0.1

/** The edge near the pointer, where it lights up: not once a point is set, nor with Ctrl held, nor where a point would catch a corner. */
export const edgeLit = (near: EdgeCandidate | null, { drawing, ctrlKey, corner }: { drawing: boolean; ctrlKey: boolean; corner: boolean }): EdgeCandidate | null =>
  drawing || ctrlKey || corner ? null : near

export function letGo({ from, edge, dragged }: RailingPress, to: Vec2): Laid | null {
  if (dragged) return Math.hypot(to.x - from.x, to.z - from.z) < PIECE_MIN ? null : { lay: 'piece', nodes: [from, to], edge }
  return edge ? { lay: 'edge', edge } : { lay: 'point', at: from }
}
