// v52: the shapes a kind of plant may have, on its card and on the furniture tool's (SPEC v52 rules 8, 9).
import type { PlantShape } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { plantShapes, SHAPE_LABELS } from './plantShapes'

/** Nothing for a kind with one shape or none (a hedge, a bed). */
export function PlantShapeRow({ kind, shape, onPick }: { kind: string; shape: string; onPick: (shape: PlantShape) => void }) {
  const shapes = plantShapes(kind)
  if (shapes.length === 0) return null
  return (
    <OptionGroup label="Shape">
      {shapes.map((one) => (
        <OptionButton key={one} selected={one === shape} onClick={() => onPick(one)}>
          {SHAPE_LABELS[one]}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}
