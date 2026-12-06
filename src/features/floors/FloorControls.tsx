// The floor settings shared by the Floor tool's card and a selected floor's card: height, and the tool's own kind and sides.
import { FLOOR_FINISH_KINDS } from '../../core/constants'
import { NATURAL } from '../../core/finishes'
import type { ColorRef, FloorFinishKind } from '../../core/types'
import { ColourRow, FinishTiles } from '../../hud/FinishPicker'
import { OptionGroup, Stepper } from '../../hud/controls'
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

/** The platform height: `Flat` at 0, else metres, in 0.05 m stops up to 1.2 m. */
export function HeightStepper({ value, onChange }: { value: number; onChange: (height: number) => void }) {
  return (
    <OptionGroup label="Height">
      <Stepper
        label="Height"
        text={formatPlatformHeight(value)}
        onStep={(direction) => onChange(stepPlatformHeight(value, direction))}
        atMin={value <= 0}
        atMax={stepPlatformHeight(value, 1) === value}
      />
    </OptionGroup>
  )
}

/** The next platform's side colour: the palette chips. */
export function SideChips({ value, onChange }: { value: ColorRef; onChange: (color: ColorRef) => void }) {
  return <ColourRow color={value} onColor={onChange} />
}
