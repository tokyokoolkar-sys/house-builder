// The selected wall's card: how high it rises.
import { wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionGroup, Stepper } from '../../hud/controls'
import { heightRange, heightText, setWallHeight, steppedHeight } from './wallHeight'
import './walls.css'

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
    </div>
  )
}
