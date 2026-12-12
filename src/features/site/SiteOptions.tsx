// v19: the Site tool's card (SPEC v19 rule 9): the Lot card, and the quick picks that arm the Floor, Railing and
// Furniture tools.
import { useMemo } from 'react'
import { FURNITURE_KINDS } from '../furniture/furnitureKinds'
import { LOT_MAX, LOT_MIN, LOT_STEP } from '../../core/constants'
import { lotOf } from '../../core/lot'
import { lotFloor } from '../../core/minLot'
import { useHouse } from '../../core/store'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { setLotSize, stepLotSide } from './lotEdit'
import { armFence, armGround, armPlant, FENCE_PICKS, GROUND_PICKS, PLANT_PICKS } from './quickPicks'

const metres = (value: number) => String(Number(value.toFixed(2)))
const formatSide = (value: number) => `${metres(value)} m`

/** The Lot card: its width (x) and depth (z), and the smallest lot what is built allows. */
function LotCard() {
  const doc = useHouse((s) => s.doc)
  const lot = lotOf(doc)
  const least = useMemo(() => lotFloor(doc), [doc])
  const rule = { min: LOT_MIN, max: LOT_MAX, step: LOT_STEP }
  return (
    <>
      <OptionGroup label="Width">
        <NumberField
          label="Lot width"
          value={lot.w}
          rule={rule}
          format={formatSide}
          onCommit={(w) => setLotSize({ w })}
          onStep={(direction) => setLotSize({ w: stepLotSide(lot.w, direction) })}
        />
      </OptionGroup>
      <OptionGroup label="Depth">
        <NumberField
          label="Lot depth"
          value={lot.d}
          rule={rule}
          format={formatSide}
          onCommit={(d) => setLotSize({ d })}
          onStep={(direction) => setLotSize({ d: stepLotSide(lot.d, direction) })}
        />
      </OptionGroup>
      <p className="column-hint">
        Smallest: {metres(least.w)} A- {metres(least.d)} m
      </p>
    </>
  )
}

/** The quick picks (SPEC v19 rule 9): one row of buttons per group, a press arms its tool. */
function QuickPicks() {
  return (
    <>
      <OptionGroup label="Ground">
        {GROUND_PICKS.map(({ kind, label }) => (
          <OptionButton key={kind} selected={false} onClick={() => armGround(kind)}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Fences">
        {FENCE_PICKS.map(({ kind, label }) => (
          <OptionButton key={kind} selected={false} onClick={() => armFence(kind)}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Plants">
        {PLANT_PICKS.map(({ kind }) => (
          <OptionButton key={kind} selected={false} onClick={() => armPlant(kind)}>
            {FURNITURE_KINDS[kind].label}
          </OptionButton>
        ))}
      </OptionGroup>
    </>
  )
}

export function SiteOptions() {
  return (
    <>
      <LotCard />
      <QuickPicks />
    </>
  )
}