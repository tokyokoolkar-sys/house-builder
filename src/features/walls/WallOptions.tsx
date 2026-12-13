// The selected wall's card: how high it rises, and what its sides and lower band are made of.
import { useState } from 'react'
import { BAND_MAX, BAND_MIN, BAND_STEP } from '../../core/constants'
import { facadeSidePart, setBand, setBandHeight, stepBand, wallBandPart, wallSidePart } from '../../core/finishEdit'
import { bottomOf, wallBaseMax, wallTop } from '../../core/levels'
import { setBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Side, Wall } from '../../core/types'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN, wallThickness } from '../../core/wallFaces'
import { useEditing, useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import { canMakeSmooth, makeSmooth } from './drawing'
import { heightRange, heightText, setWallHeight, shownHeight, steppedHeight } from './wallHeight'
import { setWallThickness, THICKNESS_PICKS } from './thickness'
import { type DrawOn, useWallSettings } from './wallSettings'
import { StandsAt } from './StandsAt'
import { LowWallOptions } from './LowWallOptions'
import { pitchedRoofsOf, roofCoversWall } from './toRoof'
import { arcOf } from './arc'
import { FACADE } from '../../core/constants'
import type { FacadeKind, Facade } from '../../core/types'
import { FACADE_STEP, setFacadeKind, setFacadeNumber, setFacadeOverOpenings, stepFacade, type FacadeNumber, isLouvre } from '../facade/facadeEdit'
import { setToRoof } from './toRoofEdit'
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

/** v16 (rule 12): the facade layer's kind, numbers and "over openings" for one side, under the part switch. */
const FACADE_KINDS_SHOWN: [FacadeKind | null, string][] = [
  [null, 'None'],
  ['louvreV', 'Louvres ↕'],
  ['louvreH', 'Louvres ↔'],
  ['screen', 'Screen'],
  ['boards', 'Boards'],
]
const FACADE_NUMBERS: { key: FacadeNumber; label: string }[] = [
  { key: 'gap', label: 'Gap' },
  { key: 'depth', label: 'Depth' },
  { key: 'size', label: 'Size' },
  { key: 'spacing', label: 'Spacing' },
]

function FacadeControls({ wall, side }: { wall: Wall; side: Side }) {
  const facade: Facade | undefined = wall.facade?.[side]
  return (
    <>
      <OptionGroup label={`Facade · ${SIDE_NAMES[side]}`}>
        {FACADE_KINDS_SHOWN.map(([kind, label]) => (
          <OptionButton key={label} selected={(facade?.kind ?? null) === kind} onClick={() => setFacadeKind(wall.id, side, kind)}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      {facade
        ? FACADE_NUMBERS.map(({ key, label }) => (
            <OptionGroup key={key} label={label}>
              <NumberField
                label={label}
                value={facade[key]}
                rule={{
                  min: key === 'spacing' ? facade.size + FACADE.spacing.overSize : FACADE[key].min,
                  max: key === 'spacing' ? FACADE.spacing.max : FACADE[key].max,
                  step: FACADE_STEP,
                }}
                format={(value) => `${value.toFixed(2)} m`}
                onCommit={(value) => setFacadeNumber(wall.id, side, key, value)}
                onStep={(direction) => stepFacade(wall.id, side, key, direction)}
              />
            </OptionGroup>
          ))
        : null}
      {facade && isLouvre(facade.kind) ? (
        <OptionGroup label="Over openings">
          <OptionButton selected={facade.overOpenings === true} onClick={() => setFacadeOverOpenings(wall.id, side, true)}>
            On
          </OptionButton>
          <OptionButton selected={facade.overOpenings !== true} onClick={() => setFacadeOverOpenings(wall.id, side, false)}>
            Off
          </OptionButton>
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
    {
      key: 'facade',
      label: 'Facade',
      part: wall.facade?.[bandSide] ? facadeSidePart(wall.id, bandSide) : undefined,
      header: <FacadeControls wall={wall} side={bandSide} />,
    },
  ]
  return <FinishPicker parts={parts} onPart={(key) => (key === 'left' || key === 'right') && setBandSide(key)} />
}

/** A thickness in centimetres, as the card shows it. */
const centimetres = (metres: number) => `${Math.round(metres * 100)} cm`

/** The thickness buttons and the field, for the tool's card and a selected wall's card (SPEC v12 rule 9). */
function ThicknessGroup({ thickness, onChange }: { thickness: number; onChange: (metres: number) => void }) {
  return (
    <OptionGroup label="Thickness">
      {THICKNESS_PICKS.map((pick) => (
        <OptionButton key={pick} selected={Math.abs(pick - thickness) < 1e-9} onClick={() => onChange(pick)}>
          {centimetres(pick)}
        </OptionButton>
      ))}
      <NumberField
        label="Thickness"
        value={thickness}
        rule={{ min: WALL_THICKNESS_MIN, max: WALL_THICKNESS_MAX, step: 0.01 }}
        format={centimetres}
        onCommit={onChange}
      />
    </OptionGroup>
  )
}

const DRAW_ON_LABELS: Record<DrawOn, string> = { centre: 'Centre', left: 'Left', right: 'Right' }

/** The wall tool's card: the thickness and which side of the drawn line the body stands (SPEC v12 rule 11). */
export function WallToolOptions() {
  const thickness = useWallSettings((s) => s.thickness)
  const drawOn = useWallSettings((s) => s.drawOn)
  const curve = useWallSettings((s) => s.curve)
  return (
    <div className="wall-height">
      <ThicknessGroup thickness={thickness} onChange={(next) => useWallSettings.setState({ thickness: next })} />
      {/* SPEC v19 rule 2: a drag from a wall's free end lays an arc that continues it. */}
      <OptionGroup label="Curve">
        <OptionButton
          selected={curve}
          title="Start a drag on a wall's free end to lay an arc that carries on from it"
          onClick={() => useWallSettings.setState({ curve: !curve })}
        >
          Curve
        </OptionButton>
      </OptionGroup>
      <OptionGroup label="Draw on">
        {(Object.keys(DRAW_ON_LABELS) as DrawOn[]).map((on) => (
          <OptionButton key={on} selected={drawOn === on} onClick={() => useWallSettings.setState({ drawOn: on })}>
            {DRAW_ON_LABELS[on]}
          </OptionButton>
        ))}
      </OptionGroup>
    </div>
  )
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
      <ThicknessGroup thickness={wallThickness(wall)} onChange={(next) => setWallThickness(wall.id, next)} />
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
      <LowWallOptions wall={wall} />
      <StandsAt value={bottomOf(wall)} max={wallBaseMax(doc, wall)} onCommit={(base) => setBase('wall', wall.id, base)} />
      {/* v15: offered where a pitched roof of the wall's level covers it, and kept while on (SPEC v15 rule 17). */}
      {wall.toRoof || roofCoversWall(doc, wall) || (arcOf(wall) && pitchedRoofsOf(doc, wall).length > 0) ? (
        <OptionGroup label="Roof">
          <OptionButton selected={Boolean(wall.toRoof)} title="The wall's top follows the roof's underside" onClick={() => setToRoof(wall.id, !wall.toRoof)}>
            Up to roof
          </OptionButton>
        </OptionGroup>
      ) : null}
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
