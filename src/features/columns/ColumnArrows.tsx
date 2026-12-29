// The selected column's arrows (SPEC v7 Q2): up on top for the height, and out from its +x side face for the
// width, which grows by twice the pull because a column is symmetric. v57 (SPEC v57 rule 16): and one both ways beside its foot
// for how high it stands. The drag shows through the column drag
// store (the column is drawn where the drag has it) and commits once, as the old handles did.
import { useAnyUnhandled } from '../../core/visibility'
import { COLUMN_HEIGHT_MIN, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { bottomOf, useLevelPlace } from '../../core/levels'
import { BASE_STEP, baseProblem, columnAt, setBase } from '../../core/standing'
import { columnHeightMax } from './columnRules'
import { useHouse } from '../../core/store'
import type { Column, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { ALWAYS, useHandleCrowd } from '../../scene/handleCrowd'
import { commonReach, tidied, type Reach } from '../../scene/handled'
import { sizeText, thinText } from '../../scene/typedSize'
import { drawnColumn, endColumnDrag, useColumnDrag, type ColumnDragKind } from './columnDrag'
import { setColumnHeight, setColumnWidth } from './columnEdit'
import { visibleHeight, widthAlong } from './columnRules'

/** v57: how far beside the column the arrow at its foot is, so that seen from above it is clear of the one on its top */
const STANDS_ASIDE = 0.3
/** v57: how far over the foot the middle of that arrow is, on screen */
const STANDS_GAP_PX = 26
/** v57: which stay where two come too close (SPEC v55 rule 32): the new one waits for the two that were always there */
const RANK = { height: ALWAYS, width: ALWAYS, stands: 0 }

/** Draws them as dragged, the held one last; the release commits them (endColumnDrag), anything else drops them. */
function preview(kind: ColumnDragKind, drawn: readonly Column[]): void {
  // The arrow gives a drag up once the house changes under it, so the house now is the one it was pressed on.
  const { doc } = useHouse.getState()
  const column = drawn[drawn.length - 1]
  useColumnDrag.setState({ drag: { id: column.id, kind, column, also: drawn.slice(0, -1), start: { x: 0, y: 0 }, grip: null, doc } })
}

function Arrows({ columns }: { columns: readonly Column[] }) {
  const column = columns[columns.length - 1]
  // While an arrow is dragged, the arrows sit where the dragged column is.
  const drawn = useColumnDrag((s) => drawnColumn(s.drag, column))
  const cutaway = useUI((s) => s.cutaway)
  const doc = useHouse((s) => s.doc)
  // v13: from where it stands, on a platform or the floor.
  const { base: floor, relation } = useLevelPlace(column.levelId)
  const base = floor + bottomOf(drawn)
  // v57 (SPEC v57 rule 26): by as much for each, from its own size; a typed one is given to each.
  const several = columns.length > 1
  const ids = columns.map(({ id }) => id)
  const reach = (limits: (own: Column) => Reach) => commonReach(columns.map(limits))
  const own = (min: number, max: number) => ({ min, max, step: METRE_STEPS.fineStep })
  const typed = (type: (ids: readonly Id[], size: number) => unknown) => (several ? { several, onType: (size: number) => void type(ids, size) } : {})
  const crowd = useHandleCrowd()
  const { at, width, height } = drawn
  // Under the down cutaway the column is a stub, so its width arrow sits on the stub, not the true height.
  const widthY = base + visibleHeight(height, cutaway, relation === 'active') / 2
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
        rule={{ ...reach((one) => ({ value: one.height, min: COLUMN_HEIGHT_MIN, max: columnHeightMax(doc, one) })), ...METRE_STEPS }}
        format={sizeText}
        number={{ rule: own(COLUMN_HEIGHT_MIN, columnHeightMax(doc, column)), ...typed(setColumnHeight) }}
        onDrag={(value) => preview('height', columns.map((one) => ({ ...one, height: tidied(one.height + value - column.height) })))}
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
        rule={{ ...reach((one) => ({ value: one.width, min: COLUMN_WIDTH_MIN, max: COLUMN_WIDTH_MAX })), ...METRE_STEPS }}
        format={thinText}
        number={{ rule: own(COLUMN_WIDTH_MIN, COLUMN_WIDTH_MAX), ...typed(setColumnWidth) }}
        onDrag={(value) => preview('width', columns.map((one) => ({ ...one, width: tidied(one.width + value - column.width) })))}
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
        rule={{ ...reach((one) => ({ value: bottomOf(one), min: 0, max: PLATFORM_HEIGHT_MAX })), step: BASE_STEP, fineStep: BASE_STEP }}
        format={sizeText}
        number={{ word: 'Stands at', named: true, aside: { x: -1, y: 0, z: 0 }, rule: { min: 0, max: PLATFORM_HEIGHT_MAX, step: BASE_STEP }, ...typed((all, size) => setBase('column', all, size)) }}
        onDrag={(value) => {
          const by = value - bottomOf(column)
          for (const one of columns.toReversed()) {
            const problem = baseProblem(doc, 'column', one.id, bottomOf(one) + by)
            if (problem) return problem
          }
          preview('base', columns.map((one) => columnAt(doc, one, bottomOf(one) + by)))
        }}
        onEnd={end}
        label="Change where the column stands"
      />
    </>
  )
}

/** Mounted under the select tool only, for the selected columns, the last of which has the arrows; what stands over the active level is not drawn. */
export function ColumnArrows({ columns }: { columns: readonly Column[] }) {
  const { id, levelId } = columns[columns.length - 1]
  const { relation } = useLevelPlace(levelId)
  const unhandled = useAnyUnhandled('column', columns)
  // Keyed, so a drag never carries over to another column.
  return relation !== 'above' && !unhandled ? <Arrows key={id} columns={columns} /> : null
}
