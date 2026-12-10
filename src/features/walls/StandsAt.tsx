// "Stands at" (SPEC v13 rule 10): where a selected wall or column stands above its level's floor, on a platform.
import { PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { BASE_STEP } from '../../core/standing'
import { NumberField, OptionGroup } from '../../hud/controls'

const RULE = { min: 0, max: PLATFORM_HEIGHT_MAX, step: BASE_STEP }
/** "0.45 m"; the floor itself reads "0.00 m" */
const standsAtText = (metres: number) => `${metres.toFixed(2)} m`

/** The card's field; one commit per change, through `onCommit`. */
export function StandsAt({ value, onCommit }: { value: number; onCommit: (metres: number) => void }) {
  return (
    <OptionGroup label="Stands at">
      <NumberField
        label="Stands at"
        value={value}
        rule={RULE}
        format={standsAtText}
        onCommit={onCommit}
      />
    </OptionGroup>
  )
}
