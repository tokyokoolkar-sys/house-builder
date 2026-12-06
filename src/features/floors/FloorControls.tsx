// The floor settings shared by the Floor tool's card and a selected floor's card: material, height, sides.
import { PALETTE_HEX } from '../../core/constants'
import type { ColorRef, FloorFinishKind } from '../../core/types'
import { OptionGroup, Stepper } from '../../hud/controls'
import { floorThumbnail } from './textures'
import { formatPlatformHeight, stepPlatformHeight } from './platformGeometry'
import './FloorOptions.css'

// v5's choices; the v6 finish cards replace these.
const FLOOR_MATERIALS = ['oak', 'tile', 'stone', 'concrete'] as const
const SIDE_COLORS = ['chalk', 'sand', 'sage', 'clay', 'slate', 'ink'] as const

const MATERIAL_LABELS: Record<(typeof FLOOR_MATERIALS)[number], string> = {
  oak: 'Oak',
  tile: 'Tile',
  stone: 'Stone',
  concrete: 'Concrete',
}

const SIDE_LABELS: Record<(typeof SIDE_COLORS)[number], string> = {
  chalk: 'Chalk',
  sand: 'Sand',
  sage: 'Sage',
  clay: 'Clay',
  slate: 'Slate',
  ink: 'Ink',
}

export function MaterialSwatches({
  value,
  onChange,
}: {
  value: FloorFinishKind
  onChange: (material: FloorFinishKind) => void
}) {
  return (
    <fieldset className="option-group floor-options">
      <legend>Material</legend>
      <div className="floor-swatches">
        {FLOOR_MATERIALS.map((material) => (
          <button
            key={material}
            type="button"
            className="floor-swatch"
            aria-pressed={value === material}
            onClick={() => onChange(material)}
          >
            <img className="floor-swatch-image" src={floorThumbnail(material)} alt="" />
            <span>{MATERIAL_LABELS[material]}</span>
          </button>
        ))}
      </div>
    </fieldset>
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

/** The paint of a platform's sides, drawn as the wall colours. */
export function SideSwatches({ value, onChange }: { value: ColorRef; onChange: (color: ColorRef) => void }) {
  return (
    <fieldset className="option-group floor-options">
      <legend>Sides</legend>
      <div className="floor-sides" role="group" aria-label="Side colour">
        {SIDE_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className="floor-side"
            aria-pressed={color === value}
            onClick={() => onChange(color)}
          >
            <span className="floor-side-chip" style={{ background: PALETTE_HEX[color] }} aria-hidden="true" />
            <span>{SIDE_LABELS[color]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
