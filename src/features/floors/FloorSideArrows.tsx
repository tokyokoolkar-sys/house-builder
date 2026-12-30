// The selected drawn floor's side arrows (SPEC v9 Q4, Q5), platforms included: one out from the middle of each
// edge on the floor's top. The pull follows the floor's outline rules (it may not cross itself or leave the lot).
import { useEffect } from 'react'
import { useIsUnhandled } from '../../core/visibility'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape, Id, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { endLatch, useBlendDrag } from './blendDrag'
import { storedBulges } from './floorOutline'
import { platformTop } from './platformGeometry'
import { useWaits } from '../../scene/handled'
import { PullArrows } from './PullArrows'

/** One commit, unless the floor is gone or is no longer the outline the pull began on. */
function resizeFloor(id: Id, began: readonly Vec2[], nodes: Vec2[], bulges: number[]): void {
  const { doc, commit } = useHouse.getState()
  if (!Object.hasOwn(doc.floors, id) || JSON.stringify(doc.floors[id].nodes) !== JSON.stringify(began)) return
  commit('Resize floor', (draft) => {
    const floor = draft.floors[id]
    floor.nodes = nodes
    // v19: the neighbours' bends are held to their new chords, as a roof's are (core/pullEdge); none kept when all are 0.
    const stored = storedBulges(bulges)
    if (stored) floor.bulges = stored
    else delete floor.bulges
  })
}

/** v46 (SPEC v46 rule 26): a blended floor's pull shown to the floor (drawn rounded) and to the floors it fuses with. */
function showPull(floor: FloorShape, pulled: { nodes: Vec2[]; bulges: number[] } | null): void {
  const { live, show } = useBlendDrag.getState()
  if (pulled) {
    const next: FloorShape = { ...floor, nodes: pulled.nodes }
    const stored = storedBulges(pulled.bulges)
    if (stored) next.bulges = stored
    else delete next.bulges
    show(next, true)
  } else if (live?.id === floor.id) {
    show(null)
    endLatch()
  }
}

function Arrows({ floor }: { floor: FloorShape }) {
  const { base, relation } = useLevelPlace(floor.levelId)
  const blended = !!floor.smoothBlend
  // A pull abandoned by the arrows going away (deselected, edit mode, undo) is let go too.
  useEffect(() => () => showPull(floor, null), [floor])
  // A level above the active one is not drawn, so it has nothing to pull.
  if (relation === 'above') return null
  return (
    <PullArrows
      nodes={floor.nodes}
      bulges={floor.bulges}
      smooth={floor.smooth}
      y={base + platformTop(floor.height)}
      label="Resize floor"
      onCommit={(began, nodes, bulges) => resizeFloor(floor.id, began, nodes, bulges)}
      onPull={blended ? (pulled) => showPull(floor, pulled) : undefined}
      ghost={!blended}
    />
  )
}

/** Under the select tool and out of edit mode only (SPEC v9 Q4), for exactly one selected floor. */
export function FloorSideArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'floor' ? s.selection.id : null))
  const floor = useHouse((s) => (id === null ? undefined : s.doc.floors[id]))
  const unhandled = useIsUnhandled('floor', floor)
  const waits = useWaits()
  return floor && !unhandled && !waits ? <Arrows key={floor.id} floor={floor} /> : null
}
