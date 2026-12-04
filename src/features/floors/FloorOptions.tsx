import { FLOOR_MATERIALS } from '../../core/constants'
import type { FloorMaterial } from '../../core/types'
import { useUI } from '../../core/ui'
import { floorThumbnail } from './textures'
import './FloorOptions.css'

const LABELS: Record<FloorMaterial, string> = {
  oak: 'Oak',
  tile: 'Tile',
  stone: 'Stone',
  concrete: 'Concrete',
}

export function FloorOptions() {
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
