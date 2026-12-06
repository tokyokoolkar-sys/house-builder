// The stair cards: the tool's card sets the next stair's width; a selected stair's card edits that stair.
import { STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { stairPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionGroup, Stepper } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { editStairWidth } from './stairEdit'
import { stepStairWidth } from './stairRules'
import { useStairSettings } from './stairSettings'
import './stairs.css'

function WidthField({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  return (
    <OptionGroup label="Width">
      <Stepper
        label="Width"
        text={`${width.toFixed(2)} m`}
        onStep={(direction) => onChange(stepStairWidth(width, direction))}
        atMin={width <= STAIR_WIDTH_MIN}
        atMax={width >= STAIR_WIDTH_MAX}
      />
    </OptionGroup>
  )
}

/** The tool's card: the width of the next stair placed. */
export function StairOptions() {
  const width = useStairSettings((s) => s.width)
  return (
    <>
      <WidthField width={width} onChange={(next) => useStairSettings.setState({ width: next })} />
      <p className="stair-hint">Click the foot, then the way it climbs. Esc starts over.</p>
    </>
  )
}

/** The card of a selected stair. */
export function SelectedStairOptions() {
  const id = useUI((s) => (s.selection?.kind === 'stair' ? s.selection.id : undefined))
  const stair = useHouse((s) => (id ? s.doc.stairs[id] : undefined))
  if (!stair) return null
  return (
    <>
      <WidthField width={stair.width} onChange={(next) => editStairWidth(stair.id, next)} />
      <FinishPicker key={stair.id} parts={[{ key: 'stair', label: 'Stair', part: stairPart(stair.id) }]} />
    </>
  )
}
