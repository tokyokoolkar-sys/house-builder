// The selected wall's card: how high it rises, and what its sides and lower band are made of.
import { useState } from 'react'
import { BAND_MAX, BAND_MIN, BAND_STEP } from '../../core/constants'
import { setBand, setBandHeight, stepBand, wallBandPart, wallSidePart } from '../../core/finishEdit'
import { wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Side, Wall } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import { canMakeSmooth, makeSmooth } from './drawing'
import { heightRange, heightText, setWallHeight, shownHeight, steppedHeight } from './wallHeight'
import './walls.css'

const SIDE_NAMES: Record<Side, string> = { left: 'Side A', right: 'Side B' }

/** The band's switch and height, for the side last chosen in the part switch. */
function BandControls({ wall, side }: { wall: Wall; side: Side }) {
  const band = wall.band?.[side]
  return (
    <>
      <OptionGroup label={`Lower band · ${SIDE_NAMES[side]}`}>
        <OptionButton selected={Boolean(band)} onClick={() => setBand(wall.id, side, true)}>
          On
        </OptionButton>
        <OptionButton selected={!band} onClick={() => setBand(wall.id, side, false)}>
          Off
        </OptionButton>
      </OptionGroup>
      {band ? (
        <OptionGroup label="Band height">
          <NumberField
            label="Band height"
            value={band.height}
            rule={{ min: BAND_MIN, max: BAND_MAX, step: BAND_STEP }}
            format={(value) => `${value.toFixed(1)} m`}
            onCommit={(value) => setBandHeight(wall.id, side, value)}
            onStep={(direction) => stepBand(wall.id, side, direction)}
          />
        </OptionGroup>
      ) : null}
    </>
  )
}

function WallFinishes({ wall }: { wall: Wall }) {
  // The band belongs to the side last chosen in the part switch; Side A until another is.
  const [bandSide, setBandSide] = useState<Side>('left')
  const parts: PickerPart[] = [
    { key: 'left', label: 'Side A', part: wallSidePart(wall.id, 'left') },
    { key: 'right', label: 'Side B', part: wallSidePart(wall.id, 'right') },
    {
      key: 'band',
      label: 'Lower band',
      part: wall.band?.[bandSide] ? wallBandPart(wall.id, bandSide) : undefined,
      header: <BandControls wall={wall} side={bandSide} />,
    },
  ]
  return <FinishPicker parts={parts} onPart={(key) => (key === 'left' || key === 'right') && setBandSide(key)} />
}

export function SelectedWallOptions() {
  const id = useUI((s) => (s.selection?.kind === 'wall' ? s.selection.id : undefined))
  const editing = useEditing()
  const doc = useHouse((s) => s.doc)
  const wall = id ? doc.walls[id] : undefined
  if (!wall) return null
  const top = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  const canSmooth = canMakeSmooth(doc, wall)
  return (
    <div className="wall-height">
      <OptionGroup label="Height">
        <NumberField
          label="Height"
          value={top}
          rule={{ min, max, step: METRE_STEPS.step }}
          format={shownHeight}
          text={heightText(doc, wall)}
          onCommit={(value) => setWallHeight(wall.id, value)}
          onStep={(direction) => setWallHeight(wall.id, steppedHeight(doc, wall, direction))}
        />
      </OptionGroup>
      {editing ? (
        <OptionGroup label="Curve">
          <OptionButton
            selected={false}
            disabled={!canSmooth}
            title={canSmooth ? 'Bend the wall to follow the wall before or after it' : 'Nothing to follow, or already smooth'}
            onClick={() => makeSmooth(wall.id)}
          >
            Make smooth
          </OptionButton>
        </OptionGroup>
      ) : null}
      <WallFinishes key={wall.id} wall={wall} />
    </div>
  )
}
