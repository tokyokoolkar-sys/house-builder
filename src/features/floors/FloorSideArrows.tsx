// The selected drawn floor's side arrows (SPEC v9 Q4, Q5), platforms included: one out from the middle of each
// edge on the floor's top. The pull follows the floor's outline rules (it may not cross itself or leave the lot).
import { useIsUnhandled } from '../../core/visibility'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape, Id, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { platformTop } from './platformGeometry'
import { PullArrows } from './PullArrows'

/** One commit, unless the floor is gone or is no longer the outline the pull began on. */
function resizeFloor(id: Id, began: readonly Vec2[], nodes: Vec2[]): void {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.floors, id) || JSON.stringify(doc.floors[id].nodes) !== JSON.stringify(began)) return
  commit('Resize floor', (draft) => void (draft.floors[id].nodes = nodes))
}

function Arrows({ floor }: { floor: FloorShape }) {
  const { base, relation } = useLevelPlace(floor.levelId)
  // A level above the active one is not drawn, so it has nothing to pull.
  if (relation === 'above') return null
  return (
    <PullArrows
      nodes={floor.nodes}
      y={base + platformTop(floor.height, 0)}
      label="Resize floor"
      onCommit={(began, nodes) => resizeFloor(floor.id, began, nodes)}
    />
  )
}

/** Under the select tool and out of edit mode only (SPEC v9 Q4), for exactly one selected floor. */
export function FloorSideArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'floor' ? s.selection.id : null))
  const floor = useHouse((s) => (id === null ? undefined : s.doc.floors[id]))
  const unhandled = useIsUnhandled('floor', floor)
  return floor && !unhandled ? <Arrows key={floor.id} floor={floor} /> : null
}
