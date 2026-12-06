// The selected wall's card: how high it rises, and what its sides and lower band are made of.
import { useState } from 'react'
import { BAND_MAX, BAND_MIN } from '../../core/constants'
import { setBand, stepBand, wallBandPart, wallSidePart } from '../../core/finishEdit'
import { wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Side, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup, Stepper } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { heightRange, heightText, setWallHeight, steppedHeight } from './wallHeight'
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
          <Stepper
            label="Band height"
            text={`${band.height.toFixed(1)} m`}
            onStep={(direction) => stepBand(wall.id, side, direction)}
            atMin={band.height <= BAND_MIN}
            atMax={band.height >= BAND_MAX}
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
  const doc = useHouse((s) => s.doc)
  const wall = id ? doc.walls[id] : undefined
  if (!wall) return null
  const top = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  return (
    <div className="wall-height">
      <OptionGroup label="Height">
        <Stepper
          label="Height"
          text={heightText(doc, wall)}
          onStep={(direction) => setWallHeight(wall.id, steppedHeight(doc, wall, direction))}
          atMin={top <= min}
          atMax={top >= max}
        />
      </OptionGroup>
      <WallFinishes key={wall.id} wall={wall} />
    </div>
  )
}
