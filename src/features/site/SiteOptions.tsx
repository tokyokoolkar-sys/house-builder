// v19: the Site tool's card (SPEC v19 rule 9): the Lot card, and the quick picks that arm the Floor, Railing and
// Furniture tools.
import { useMemo } from 'react'
import { FURNITURE_KINDS } from '../furniture/furnitureKinds'
import { useClay, useClayStore } from '../../core/clay'
import { LOT_MAX, LOT_MIN, LOT_STEP } from '../../core/constants'
import { lotOf } from '../../core/lot'
import { lotFloor } from '../../core/minLot'
import { showBrief } from '../sitediagram/briefStore'
import { useHouse } from '../../core/store'
import { styleOf } from '../../core/streetStyle'
import type { StreetContext } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { setLotSize, stepLotSide } from './lotEdit'
import { pressStreet, setStreetHex, setStreetStyle, setWind, shuffleStreet, STREET_SIDE_LABELS, STREET_STYLE_LABELS, WIND_BEARINGS } from './streetEdit'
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
        Smallest: {metres(least.w)} × {metres(least.d)} m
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

/** v23 (SPEC v23 X3): the street sides (as seen in Plan), a new seed for the neighbours, and the wind's compass bearing. */
function StreetCard() {
  const context = useHouse((s) => s.doc.site.context)
  return (
    <>
      <StreetRows context={context} />
      {/* v23 (SPEC v23 D2): the challenge's brief, again, once a street is set */}
      {context && (
        <OptionGroup label="Challenge">
          <OptionButton selected={false} onClick={() => showBrief()}>
            Brief
          </OptionButton>
        </OptionGroup>
      )}
    </>
  )
}

/** The Street, Street style, Neighbours and Wind rows for a given context (none = no street); a component of its own so tests can render one. */
export function StreetRows({ context }: { context: StreetContext | undefined }) {
  const streets = context?.streets ?? []
  const clay = useClay()
  const setClay = useClayStore((s) => s.setClay)
  return (
    <>
      <OptionGroup label="Street">
        {STREET_SIDE_LABELS.map(({ side, label }) => (
          <OptionButton key={side} selected={streets.includes(side)} onClick={() => pressStreet(side)}>
            {label}
          </OptionButton>
        ))}
        {context && (
          <OptionButton selected={false} onClick={() => shuffleStreet()}>
            Shuffle
          </OptionButton>
        )}
      </OptionGroup>
      {context && (
        <>
          {/* v45, v53 (SPEC v53 rules 43, 44): the kind of street, saved with it; the neighbours in colour or clay, this browser's */}
          <OptionGroup label="Street style">
            {STREET_STYLE_LABELS.map(({ style, label }) => (
              <OptionButton key={style} selected={styleOf(context) === style} onClick={() => setStreetStyle(style)}>
                {label}
              </OptionButton>
            ))}
          </OptionGroup>
          {/* v47 (SPEC v47 rule 14): the asphalt and the plain concrete hex-tiled; the sidewalk never */}
          <OptionGroup label="Hex tiling">
            <OptionButton selected={context.hex === false} onClick={() => setStreetHex(false)}>
              Off
            </OptionButton>
            <OptionButton selected={context.hex !== false} onClick={() => setStreetHex(true)}>
              On
            </OptionButton>
          </OptionGroup>
          <OptionGroup label="Neighbours">
            <OptionButton selected={clay === 'off'} onClick={() => setClay('off')}>
              Colour
            </OptionButton>
            <OptionButton selected={clay === 'on'} onClick={() => setClay('on')}>
              Clay
            </OptionButton>
          </OptionGroup>
        </>
      )}
      {context && (
        <OptionGroup label="Wind from">
          {WIND_BEARINGS.map(({ bearing, label }) => (
            <OptionButton key={bearing} selected={context.wind === bearing} onClick={() => setWind(bearing)}>
              {label}
            </OptionButton>
          ))}
        </OptionGroup>
      )}
    </>
  )
}

export function SiteOptions() {
  return (
    <>
      <LotCard />
      <StreetCard />
      <QuickPicks />
    </>
  )
}