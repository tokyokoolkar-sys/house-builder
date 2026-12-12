// "Railing on free edges" (SPEC v15 rule 9): on a floor or platform's card, a flat roof's, or a level's slab card. One
// commit adds a railing to every run of free edges; pressed again it adds nothing where a railing already runs.
import type { Id } from '../../core/types'
import { addFreeEdgeRailings } from './railingEdit'

export function RailingOnFreeEdges({ kind, id }: { kind: 'floor' | 'roof'; id: Id }) {
  return (
    <button type="button" className="option-button" onClick={() => addFreeEdgeRailings({ kind, id })}>
      Railing on free edges
    </button>
  )
}

/** On a level's slab card: the free edges of the rooms the slab is made of. */
export function SlabRailingOnFreeEdges({ levelId }: { levelId: Id }) {
  return (
    <button type="button" className="option-button" onClick={() => addFreeEdgeRailings({ kind: 'slab', levelId })}>
      Railing on free edges
    </button>
  )
}
