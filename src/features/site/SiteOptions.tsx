// v19: the Site tool's card (SPEC v19 rule 9): the Lot card, and (track S) the quick picks.
import { useMemo } from 'react'
import { LOT_MAX, LOT_MIN, LOT_STEP } from '../../core/constants'
import { lotOf } from '../../core/lot'
import { lotFloor } from '../../core/minLot'
import { useHouse } from '../../core/store'
import { NumberField, OptionGroup } from '../../hud/controls'
import { setLotSize, stepLotSide } from './lotEdit'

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
        Smallest: {metres(least.w)} × {metres(least.d)} m
      </p>
    </>
  )
}

export function SiteOptions() {
  return (
    <>
      <LotCard />
      {/* Track S: the quick picks go here (a ground finish arms the Floor tool, a fence kind the Railing tool, the
          Outdoor group the Furniture tool; SPEC v19 rule 9). */}
    </>
  )
}
