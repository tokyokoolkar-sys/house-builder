import { FLOOR_MATERIALS } from '../../core/constants'
import type { FloorMaterial } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { floorThumbnail } from './textures'
import './FloorOptions.css'

const LABELS: Record<FloorMaterial, string> = {
  oak: 'Oak',
  tile: 'Tile',
  stone: 'Stone',
  concrete: 'Concrete',
}

/** The floor tool's card: Floor | Void first; Floor mode shows the floor's own settings. */
export function FloorOptions() {
  const mode = useUI((s) => s.floorMode)
  const setMode = useUI((s) => s.setFloorMode)
  return (
    <>
      <OptionGroup label="Mode">
        <OptionButton selected={mode === 'floor'} onClick={() => setMode('floor')}>
          Floor
        </OptionButton>
        <OptionButton selected={mode === 'void'} onClick={() => setMode('void')}>
          Void
        </OptionButton>
      </OptionGroup>
      {mode === 'floor' ? <MaterialOptions /> : <p className="floor-hint">Click points to cut a void in this level&apos;s floor.</p>}
    </>
  )
}

function MaterialOptions() {
  const current = useUI((s) => s.floorMaterial)
  const setMaterial = useUI((s) => s.setFloorMaterial)
  return (
    <fieldset className="option-group floor-options">
      <legend>Material</legend>
      <div className="floor-swatches">
        {FLOOR_MATERIALS.map((material) => (
          <button
            key={material}
            type="button"
            className="floor-swatch"
            aria-pressed={current === material}
            onClick={() => setMaterial(material)}
          >
            <img className="floor-swatch-image" src={floorThumbnail(material)} alt="" />
            <span>{LABELS[material]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
