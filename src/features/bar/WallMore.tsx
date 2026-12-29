// v57 (SPEC v57 rule 19): what More has of walls: smooth curve, the pattern of each side, and the finishes the bar has no swatch for: the
// lower band of each side, the ends and the top. Their sizes are at their handles.
import { useMemo } from 'react'
import { BAND_MAX, BAND_MIN, BAND_STEP } from '../../core/constants'
import { shared } from '../../core/editEach'
import { partsAsOne, resetWallSkin, setBand, setBandHeight, stepBand, wallBandPart, type WallSkinPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { Wall } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { presetOf } from '../facade/card/presets'
import { canMakeSmooth, makeSmooth } from '../walls/drawing'
import { wallSkinOf } from '../walls/wallSkinPart'
import { useBar } from './barState'
import { everyOf, type Which } from './kinds/record'
import { MIXED } from './mixed'
import { namedSides, type NamedSide } from './sideNames'
import { WideLine } from './WidePanel'

const bandOf = ({ of }: NamedSide) => (wall: Wall) => wall.band?.[of(wall.id)]

function Band({ walls, side }: { walls: readonly Wall[]; side: NamedSide }) {
  const ids = walls.map(({ id }) => id)
  const on = shared(walls, (wall) => bandOf(side)(wall) !== undefined)
  const bands = walls.flatMap((wall) => bandOf(side)(wall) ?? [])
  const height = shared(bands, (band) => band.height)
  return (
    <>
      <OptionGroup label={`Lower band, ${side.label.toLowerCase()}`}>
        <OptionButton selected={!on.mixed && on.value} onClick={() => setBand(ids, side.of, true)}>
          On
        </OptionButton>
        <OptionButton selected={!on.mixed && !on.value} onClick={() => setBand(ids, side.of, false)}>
          Off
        </OptionButton>
        {on.mixed ? <span>{MIXED}</span> : null}
      </OptionGroup>
      {bands.length > 0 ? (
        <OptionGroup label="Band height">
          <NumberField
            label="Band height"
            value={height.value}
            mixed={height.mixed}
            rule={{ min: BAND_MIN, max: BAND_MAX, step: BAND_STEP }}
            format={(value) => `${value.toFixed(1)} m`}
            onCommit={(value) => setBandHeight(ids, side.of, value)}
            onStep={(direction) => stepBand(ids, side.of, direction)}
          />
        </OptionGroup>
      ) : null}
    </>
  )
}

/** v42 (SPEC v42 P3): "Same as outside", lit while the ends or top are unpainted; a press clears their paint. */
export function SkinHeader({ walls, which }: { walls: readonly Wall[]; which: WallSkinPart }) {
  return (
    <OptionGroup label={which === 'ends' ? 'Ends' : 'Top'}>
      <OptionButton selected={walls.every((wall) => !wall[which])} onClick={() => resetWallSkin(walls.map(({ id }) => id), which)}>
        Same as outside
      </OptionButton>
    </OptionGroup>
  )
}

export function WallMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const seen = useBar((s) => s.sides)
  const walls = everyOf(which).flatMap((id) => (Object.hasOwn(doc.walls, id) ? [doc.walls[id]] : []))
  const smooth = useMemo(() => everyOf(which).some((id) => Object.hasOwn(doc.walls, id) && canMakeSmooth(doc, doc.walls[id])), [doc, which])
  if (walls.length === 0) return null
  const ids = walls.map(({ id }) => id)
  const sides = namedSides(doc, ids, seen)
  const parts: PickerPart[] = [
    ...sides.map((side) => {
      const banded = walls.filter(bandOf(side)).map(({ id }) => wallBandPart(id, side.of(id)))
      return { key: side.label, label: `Band, ${side.label.toLowerCase()}`, part: banded.length > 0 ? partsAsOne(banded) : undefined, header: <Band walls={walls} side={side} /> }
    }),
    ...(['ends', 'top'] as const).map((skin) => ({
      key: skin,
      label: skin === 'ends' ? 'Ends' : 'Top',
      part: partsAsOne(ids.map((id) => wallSkinOf(id, skin))),
      header: <SkinHeader walls={walls} which={skin} />,
    })),
  ]
  return (
    <>
      <FinishPicker key={which.id} parts={parts} />
      <OptionGroup label="Curve">
        <OptionButton
          selected={false}
          disabled={!smooth}
          title={smooth ? 'Bend the wall to follow the wall before or after it' : 'Nothing to follow, or already smooth'}
          onClick={() => makeSmooth(ids)}
        >
          Make smooth
        </OptionButton>
      </OptionGroup>
      {/* A pattern is one face's own work, cell by cell. */}
      {walls.length > 1
        ? null
        : sides.map(({ label, of }) => {
            const facade = walls[0].facade?.[of(ids[0])]
            return <WideLine key={label} label={`Pattern, ${label.toLowerCase()}`} value={facade ? (presetOf(facade)?.name ?? 'Pattern') : 'None'} what={of(ids[0])} />
          })}
    </>
  )
}
