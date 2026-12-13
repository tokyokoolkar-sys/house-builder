// "Stands at" (SPEC v13 rule 10): where a selected wall or column stands above its level's floor, on a platform.
import { PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { BASE_STEP } from '../../core/standing'
import { NumberField, OptionGroup } from '../../hud/controls'

/** "0.45 m"; the floor itself reads "0.00 m" */
const standsAtText = (metres: number) => `${metres.toFixed(2)} m`

/**
 * The card's field; one commit per change, through `onCommit`. A column keeps the platform limit, 1.2 m; v24 (SPEC H1): a
 * wall's card passes `max`, its level's height less 0.3, so a wall can hang.
 */
export function StandsAt({ value, max = PLATFORM_HEIGHT_MAX, onCommit }: { value: number; max?: number; onCommit: (metres: number) => void }) {
  return (
    <OptionGroup label="Stands at">
      <NumberField
        label="Stands at"
        value={value}
        rule={{ min: 0, max, step: BASE_STEP }}
        format={standsAtText}
        onCommit={onCommit}
      />
    </OptionGroup>
  )
}
