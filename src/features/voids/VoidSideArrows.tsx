// The selected void's side arrows (SPEC v9 Q4, Q5): one out from the middle of each edge, on its level's floor. The
// pull follows the void's outline rules, which are the floor's (it may not cross itself or leave the lot).
import { useIsUnhandled } from '../../core/visibility'
import { FLOOR_Y } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id, Vec2, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { useWaits } from '../../scene/handled'
import { storedBulges } from '../floors/floorOutline'
import { PullArrows } from '../floors/PullArrows'

/** One commit, unless the void is gone or is no longer the outline the pull began on. v39: its bends kept. */
function resizeVoid(id: Id, began: readonly Vec2[], nodes: Vec2[], bulges: number[]): void {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.voids, id) || JSON.stringify(doc.voids[id].nodes) !== JSON.stringify(began)) return
  commit('Resize void', (draft) => {
    const target = draft.voids[id]
    target.nodes = nodes
    const stored = storedBulges(bulges)
    if (stored) target.bulges = stored
    else delete target.bulges
  })
}

function Arrows({ shape }: { shape: Void }) {
  const { base, relation } = useLevelPlace(shape.levelId)
  // A level above the active one is not drawn, so it has nothing to pull. v39 (SPEC v39 rule 5): nor has a round
  // void, whose two edges have no neighbours to stretch; its points resize it.
  if (relation === 'above' || shape.nodes.length < 3) return null
  return (
    <PullArrows
      nodes={shape.nodes}
      bulges={shape.bulges}
      y={base + FLOOR_Y}
      label="Resize void"
      onCommit={(began, nodes, bulges) => resizeVoid(shape.id, began, nodes, bulges)}
    />
  )
}

/** Under the select tool and out of edit mode only (SPEC v9 Q4), for exactly one selected void. */
export function VoidSideArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'void' ? s.selection.id : null))
  const shape = useHouse((s) => (id === null ? undefined : s.doc.voids[id]))
  const unhandled = useIsUnhandled('void', shape)
  const waits = useWaits()
  return shape && !unhandled && !waits ? <Arrows key={shape.id} shape={shape} /> : null
}