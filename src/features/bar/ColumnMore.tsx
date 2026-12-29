// v57 (SPEC v57 rule 19): More of a column: nothing, for its sizes stand on it. One that follows another part has no handles, so its width is
// here; how tall it is and where it stands are that part's to say (SPEC v48 rule 5).
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN } from '../../core/constants'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import { NumberField, OptionGroup } from '../../hud/controls'
import { METRE_STEPS } from '../../scene/arrowMath'
import { setColumnWidth } from '../columns/columnEdit'
import { stepColumnWidth } from '../columns/columnRules'
import { followerOfSelection } from '../follow/group'
import { everyOf, type Which } from './kinds/record'

export function ColumnMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const ids = everyOf(which).filter((id) => followerOfSelection(doc, { kind: 'column', id }))
  if (ids.length === 0) return null
  const { value, mixed } = shared(ids, (id) => doc.columns[id].width)
  return (
    <OptionGroup label="Width">
      <NumberField
        label="Width"
        value={value}
        mixed={mixed}
        rule={{ min: COLUMN_WIDTH_MIN, max: COLUMN_WIDTH_MAX, step: METRE_STEPS.step }}
        format={(width) => `${width.toFixed(2)} m`}
        onCommit={(width) => setColumnWidth(ids, width)}
        onStep={(direction) => setColumnWidth(ids, (own) => stepColumnWidth(own, direction))}
      />
    </OptionGroup>
  )
}
