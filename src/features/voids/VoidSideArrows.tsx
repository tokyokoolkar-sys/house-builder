// The selected void's side arrows (SPEC v9 Q4, Q5): one out from the middle of each edge, on its level's floor. The
// pull follows the void's outline rules, which are the floor's (it may not cross itself or leave the lot). v57 (SPEC v57 rule 16): a
// round one has one arrow, for its diameter.
import { useMemo, useState } from 'react'
import { useIsUnhandled } from '../../core/visibility'
import { FLOOR_Y } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { lotSpan } from '../../core/lot'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { Id, Vec2, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { tidied, useWaits } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
import { curvesOnLot, floorOutline, storedBulges } from '../floors/floorOutline'
import { PullArrows, PullGhost } from '../floors/PullArrows'
import { circleOf } from '../roofs/outline'
import type { Circle } from '../walls/arc'
import { MIN_VOID_RADIUS, resizedCircle } from './voidEdits'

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

/** At the second of its two points, where the click that drew it set its edge. */
function DiameterArrow({ shape, circle, y }: { shape: Void; circle: Circle; y: number }) {
  const doc = useHouse((s) => s.doc)
  const [pulled, setPulled] = useState<number | null>(null)
  const bulges = shape.bulges ?? []
  const now = tidied(2 * circle.radius)
  const { center } = circle
  const edge = shape.nodes[1]
  const direction = { x: (edge.x - center.x) / circle.radius, y: 0, z: (edge.z - center.z) / circle.radius }
  const reach = (pulled ?? now) / 2
  return (
    <>
      {pulled !== null ? <PullGhost nodes={floorOutline(resizedCircle({ nodes: shape.nodes, bulges }, circle, pulled))} y={y} /> : null}
      <ArrowHandle
        name="diameter"
        at={{ x: center.x + direction.x * reach, y, z: center.z + direction.z * reach }}
        direction={direction}
        gapPx={HANDLE_GAP_PX}
        value={now}
        // One that was made smaller by its points can grow all the same.
        rule={{ min: Math.min(now, 2 * MIN_VOID_RADIUS), max: lotSpan(doc), ...METRE_STEPS }}
        // Its middle stays, so the other side goes as far.
        valueAt={(along, start) => start + 2 * along}
        format={sizeText}
        label="Resize void"
        number={{ word: 'Diameter', named: true }}
        onDrag={(diameter) => {
          if (!curvesOnLot(doc, resizedCircle({ nodes: shape.nodes, bulges }, circle, diameter))) return OFF_LOT
          setPulled(diameter)
        }}
        onEnd={(diameter) => {
          setPulled(null)
          if (diameter === null) return
          const made = resizedCircle({ nodes: shape.nodes, bulges }, circle, diameter)
          resizeVoid(shape.id, shape.nodes, made.nodes, made.bulges)
        }}
      />
    </>
  )
}

function Arrows({ shape }: { shape: Void }) {
  const { base, relation } = useLevelPlace(shape.levelId)
  const circle = useMemo(() => circleOf(shape.nodes, shape.bulges ?? []), [shape.nodes, shape.bulges])
  // A level above the active one is not drawn, so it has nothing to pull. v39 (SPEC v39 rule 5): of two edges neither has a neighbour
  // to stretch; round, they have their diameter, else their points alone.
  if (relation === 'above') return null
  if (shape.nodes.length < 3) return circle ? <DiameterArrow shape={shape} circle={circle} y={base + FLOOR_Y} /> : null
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
