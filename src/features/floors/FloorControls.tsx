// The floor settings shared by the Floor tool's card and a selected floor's card: height, and the tool's own kind and sides.
import { FLOOR_FINISH_KINDS, PLATFORM_HEIGHT_MAX, PLATFORM_HEIGHT_STEP } from '../../core/constants'
import { NATURAL } from '../../core/finishes'
import type { ColorRef, FloorFinishKind } from '../../core/types'
import { ColourRow, FinishTiles } from '../../hud/FinishPicker'
import { NumberField, OptionGroup } from '../../hud/controls'
import { formatPlatformHeight, stepPlatformHeight } from './platformGeometry'

/** The kind of the next floor, each tile in its own natural colour (a new floor takes the kind in that colour). */
export function KindTiles({ value, onChange }: { value: FloorFinishKind; onChange: (kind: FloorFinishKind) => void }) {
  return (
    <FinishTiles
      family="floor"
      kinds={FLOOR_FINISH_KINDS}
      kind={value}
      color={NATURAL.floor[value]}
      colorFor={(kind) => NATURAL.floor[kind as FloorFinishKind]}
      onKind={(kind) => onChange(kind as FloorFinishKind)}
    />
  )
}

/** The platform height: `Flat` at 0, else metres, in 0.05 m stops up to 1.2 m. v13: `min` is below 0 for a sunken floor on the ground. */
export function HeightField({ value, onChange, min = 0 }: { value: number; onChange: (height: number) => void; min?: number }) {
  return (
    <OptionGroup label="Height">
      <NumberField
        label="Height"
        value={value}
        rule={{ min, max: PLATFORM_HEIGHT_MAX, step: PLATFORM_HEIGHT_STEP }}
        format={formatPlatformHeight}
        onCommit={onChange}
        onStep={(direction) => onChange(stepPlatformHeight(value, direction, min))}
      />
    </OptionGroup>
  )
}

/** The next platform's side colour: the palette chips. */
export function SideChips({ value, onChange }: { value: ColorRef; onChange: (color: ColorRef) => void }) {
  return <ColourRow color={value} onColor={onChange} />
}
