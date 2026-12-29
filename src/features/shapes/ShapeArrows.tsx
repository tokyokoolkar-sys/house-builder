// The selected shape's size arrows in build mode (SPEC v10 Q11), standing 14 px clear of it as v9's do. Each drags
// one size; the shape shows the change through the shape drag store, and the release commits it, "Resize shape".
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { sizeText } from '../../scene/typedSize'
import { arrowValue, radiusAlong, resizedShape, shapeArrows, SIZE_RULE, type ShapeArrowName } from './resize'
import { endShapeDrag, previewShape, useShapeDrag } from './shapeDrag'

/** v57: what each measures; a round one's is its diameter */
const WORDS: Record<ShapeArrowName, string> = { 'side:x+': 'Width', 'side:x-': 'Width', 'side:z+': 'Depth', 'side:z-': 'Depth', top: 'Height', radius: 'Across' }

/** Mount it keyed by the shape, so a drag never carries over to another one. */
export function ShapeArrows({ shape }: { shape: FreeShape }) {
  // While a drag is under way the arrows ride the shape as drawn; each pull still starts from the stored shape.
  const drawn = useShapeDrag((s) => (s.drag?.id === shape.id ? s.drag.shape : shape))
  const doc = useHouse((s) => s.doc)
  const { relation } = useLevelPlace(shape.levelId)
  if (relation === 'above') return null
  return shapeArrows(doc, drawn).map(({ name, at, direction }) => (
    <ArrowHandle
      key={name}
      name={name}
      at={at}
      direction={direction}
      gapPx={HANDLE_GAP_PX}
      value={arrowValue(shape, name)}
      valueAt={name === 'radius' ? radiusAlong : undefined}
      rule={SIZE_RULE}
      format={sizeText}
      number={{ word: WORDS[name] }}
      onDrag={(size) => {
        const next = resizedShape(useHouse.getState().doc, shape, name, size)
        if (typeof next === 'string') return next
        previewShape('resize', next)
      }}
      onEnd={(size) => endShapeDrag(size !== null)}
      label="Resize shape"
    />
  ))
}
