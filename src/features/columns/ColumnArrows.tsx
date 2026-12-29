// The selected column's arrows (SPEC v7 Q2): up on top for the height, and out from its +x side face for the
// width, which grows by twice the pull because a column is symmetric. v57 (SPEC v57 rule 16): and one both ways beside its foot
// for how high it stands. The drag shows through the column drag
// store (the column is drawn where the drag has it) and commits once, as the old handles did.
import { useIsUnhandled } from '../../core/visibility'
import { COLUMN_HEIGHT_MIN, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { bottomOf, levelBase } from '../../core/levels'
import { BASE_STEP, baseProblem, columnAt } from '../../core/standing'
import { columnHeightMax } from './columnRules'
import { useHouse } from '../../core/store'
import type { Column } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { ALWAYS, useHandleCrowd } from '../../scene/handleCrowd'
import { sizeText } from '../../scene/typedSize'
import { endColumnDrag, useColumnDrag, type ColumnDragKind } from './columnDrag'
import { visibleHeight, widthAlong } from './columnRules'

/** v57: how far beside the column the arrow at its foot is, so that seen from above it is clear of the one on its top */
const STANDS_ASIDE = 0.3
/** v57: how far over the foot the middle of that arrow is, on screen */
const STANDS_GAP_PX = 26
/** v57: which stay where two come too close (SPEC v55 rule 32): the new one waits for the two that were always there */
const RANK = { height: ALWAYS, width: ALWAYS, stands: 0 }

/** Draws the column as dragged; the release commits it (endColumnDrag), anything else drops it. */
function preview(column: Column, kind: ColumnDragKind, next: Column): void {
  // The arrow gives a drag up once the house changes under it, so the house now is the one it was pressed on.
  const { doc } = useHouse.getState()
  useColumnDrag.setState({ drag: { id: column.id, kind, column: next, start: { x: 0, y: 0 }, grip: null, doc } })
}

function Arrows({ column }: { column: Column }) {
  // While an arrow is dragged, the arrows sit where the dragged column is.
  const drawn = useColumnDrag((s) => (s.drag?.id === column.id ? s.drag.column : column))
  const cutaway = useUI((s) => s.cutaway)
  // v13: from where it stands, on a platform or the floor.
  const base = useHouse((s) => levelBase(s.doc, column.levelId)) + bottomOf(drawn)
  const max = useHouse((s) => columnHeightMax(s.doc, column))
  const crowd = useHandleCrowd()
  const { at, width, height } = drawn
  // Under the down cutaway the column is a stub, so its width arrow sits on the stub, not the true height.
  const widthY = base + visibleHeight(height, cutaway, true) / 2
  const end = (value: number | null) => endColumnDrag(value !== null)
  return (
    <>
      <ArrowHandle
        name="height"
        crowd={crowd}
        rank={RANK.height}
        at={{ x: at.x, y: base + height, z: at.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={column.height}
        rule={{ min: COLUMN_HEIGHT_MIN, max, ...METRE_STEPS }}
        format={sizeText}
        onDrag={(value) => void preview(column, 'height', { ...column, height: value })}
        onEnd={end}
        label="Change column height"
      />
      <ArrowHandle
        name="width"
        crowd={crowd}
        rank={RANK.width}
        at={{ x: at.x + width / 2, y: widthY, z: at.z }}
        direction={{ x: 1, y: 0, z: 0 }}
        value={column.width}
        valueAt={(along, start) => widthAlong(start, along)}
        rule={{ min: COLUMN_WIDTH_MIN, max: COLUMN_WIDTH_MAX, ...METRE_STEPS }}
        format={sizeText}
        onDrag={(value) => void preview(column, 'width', { ...column, width: value })}
        onEnd={end}
        label="Change column width"
      />
      <ArrowHandle
        name="stands"
        shape="double"
        crowd={crowd}
        rank={RANK.stands}
        at={{ x: at.x - width / 2 - STANDS_ASIDE, y: base, z: at.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        gapPx={STANDS_GAP_PX}
        value={bottomOf(column)}
        // By the field's steps with Alt too: a bottom is stored so.
        rule={{ min: 0, max: PLATFORM_HEIGHT_MAX, step: BASE_STEP, fineStep: BASE_STEP }}
        format={sizeText}
        number={{ word: 'Stands at', named: true, aside: { x: -1, y: 0, z: 0 } }}
        onDrag={(value) => {
          const { doc } = useHouse.getState()
          const problem = baseProblem(doc, 'column', column.id, value)
          if (problem) return problem
          preview(column, 'base', columnAt(doc, column, value))
        }}
        onEnd={end}
        label="Change where the column stands"
      />
    </>
  )
}

/** Mounted under the select tool only, for the active level's selected column. */
export function ColumnArrows({ column }: { column: Column }) {
  const active = useUI((s) => s.activeLevelId === column.levelId)
  const unhandled = useIsUnhandled('column', column)
  return active && !unhandled ? <Arrows column={column} /> : null
}
