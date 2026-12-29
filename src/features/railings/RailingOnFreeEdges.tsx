// "Railing on free edges" (SPEC v15 rule 9): in More of a floor or platform and of a flat roof, and on a storey's card. One
// commit adds a railing to every run of free edges. v57 (SPEC v57 rule 19): where there is none it is grey and says why.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { addFreeEdgeRailings, railingsForFreeEdges, type FreeEdgeSource } from './railingEdit'

export function RailingOnFreeEdges({ kind, ids }: { kind: 'floor' | 'roof'; ids: readonly Id[] }) {
  const doc = useHouse((s) => s.doc)
  const [sources, never] = useMemo(() => {
    const all = ids.map((id): FreeEdgeSource => ({ kind, id }))
    const made = railingsForFreeEdges(doc, all)
    return [all, typeof made === 'string' ? made : null]
  }, [doc, kind, ids])
  return (
    <OptionGroup label="Railing">
      <OptionButton selected={false} disabled={never !== null} title={never ?? undefined} onClick={() => addFreeEdgeRailings(...sources)}>
        On free edges
      </OptionButton>
      {never ? <span>{never}</span> : null}
    </OptionGroup>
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
