// v52: the shapes a kind of plant may have, on its card and on the furniture tool's (SPEC v52 rules 8, 9).
import type { PlantShape } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { plantShapes, SHAPE_LABELS } from './plantShapes'

interface PlantShapeRowProps {
  kind: string
  shape: string
  onPick: (shape: PlantShape) => void
  /** New shape, after the shapes: grows the plant again */
  onRegrow?: () => void
}

/** Nothing for a kind with no shape to pick and nothing to grow again (a sofa; a hedge not yet placed). */
export function PlantShapeRow({ kind, shape, onPick, onRegrow }: PlantShapeRowProps) {
  const shapes = plantShapes(kind)
  if (shapes.length === 0 && !onRegrow) return null
  return (
    <OptionGroup label="Shape">
      {shapes.map((one) => (
        <OptionButton key={one} selected={one === shape} onClick={() => onPick(one)}>
          {SHAPE_LABELS[one]}
        </OptionButton>
      ))}
      {onRegrow ? (
        <OptionButton selected={false} onClick={onRegrow}>
          New shape
        </OptionButton>
      ) : null}
    </OptionGroup>
  )
}
