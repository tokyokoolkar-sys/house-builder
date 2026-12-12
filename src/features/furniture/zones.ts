// v18: the floor areas a piece needs to be used (SPEC v18 rule 9). Track Z owns this file; phase A gives none.
import type { Furniture, Vec2 } from '../../core/types'

export interface Zone {
  /** the zone's outline on the plan */
  outline: Vec2[]
}

export function zonesOf(piece: Furniture): Zone[] {
  void piece
  return []
}
