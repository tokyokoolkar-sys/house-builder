// "Railing on free edges" (SPEC v15 rule 9): on a floor or platform's card, or a flat roof's. One commit adds a railing
// to every run of free edges; pressed again it adds nothing where a railing already runs.
import type { Id } from '../../core/types'
import { addFreeEdgeRailings } from './railingEdit'

export function RailingOnFreeEdges({ kind, id }: { kind: 'floor' | 'roof'; id: Id }) {
  return (
    <button type="button" className="option-button" onClick={() => addFreeEdgeRailings({ kind, id })}>
      Railing on free edges
    </button>
  )
}
