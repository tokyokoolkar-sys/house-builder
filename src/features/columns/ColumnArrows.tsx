// The selected column's two arrows (SPEC v7 Q2): up on top for the height, and out from its +x side face for the
// width, which grows by twice the pull because a column is symmetric. The drag shows through the column drag
// store (the column is drawn where the drag has it) and commits once, as the old handles did.
import { useIsUnhandled } from '../../core/visibility'
import { COLUMN_HEIGHT_MIN, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN } from '../../core/constants'
import { bottomOf, levelBase } from '../../core/levels'
import { columnHeightMax } from './columnRules'
import { useHouse } from '../../core/store'
import type { Column } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { endColumnDrag, useColumnDrag, type ColumnDragKind } from './columnDrag'
import { visibleHeight, widthAlong } from './columnRules'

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
  const base = useHouse((s) => levelBase(s.doc, column.levelId)) + bottomOf(column)
  const max = useHouse((s) => columnHeightMax(s.doc, column))
  const { at, width, height } = drawn
  // Under the down cutaway the column is a stub, so its width arrow sits on the stub, not the true height.
  const widthY = base + visibleHeight(height, cutaway, true) / 2
  const end = (value: number | null) => endColumnDrag(value !== null)
  return (
    <>
      <ArrowHandle
        name="height"
        at={{ x: at.x, y: base + height, z: at.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={column.height}
        rule={{ min: COLUMN_HEIGHT_MIN, max, ...METRE_STEPS }}
        format={formatMetres}
        onDrag={(value) => void preview(column, 'height', { ...column, height: value })}
        onEnd={end}
        label="Change column height"
      />
      <ArrowHandle
        name="width"
        at={{ x: at.x + width / 2, y: widthY, z: at.z }}
        direction={{ x: 1, y: 0, z: 0 }}
        value={column.width}
        valueAt={(along, start) => widthAlong(start, along)}
        rule={{ min: COLUMN_WIDTH_MIN, max: COLUMN_WIDTH_MAX, ...METRE_STEPS }}
        format={formatMetres}
        onDrag={(value) => void preview(column, 'width', { ...column, width: value })}
        onEnd={end}
        label="Change column width"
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
