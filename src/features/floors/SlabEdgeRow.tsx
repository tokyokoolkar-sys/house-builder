// The level card's "Slab edge" row (SPEC v8.1 Q5): one finish for the whole edge of the slab the level
// stands on, or "Same as ceiling below", which stores nothing.
import { resetSlabEdge } from '../../core/finishEdit'
import { levelIndex } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { SlabRailingOnFreeEdges } from '../railings/RailingOnFreeEdges'
import { levelSlabEdgePart } from './slabEdge'

/** Nothing for the ground level, which stands on no slab. */
export function SlabEdgeRow({ levelId }: { levelId: Id }) {
  const upper = useHouse((s) => levelIndex(s.doc, levelId) > 0)
  const unset = useHouse((s) => !s.doc.levels[levelIndex(s.doc, levelId)]?.slabEdge)
  if (!upper) return null
  return (
    <>
      <OptionGroup label="Slab edge">
        <OptionButton selected={unset} onClick={() => resetSlabEdge(levelId)}>
          Same as ceiling below
        </OptionButton>
      </OptionGroup>
      <FinishPicker key={levelId} parts={[{ key: 'slabEdge', label: 'Slab edge', part: levelSlabEdgePart(levelId) }]} />
      <SlabRailingOnFreeEdges levelId={levelId} />
    </>
  )
}
