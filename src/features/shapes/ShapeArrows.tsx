// The selected shape's size arrows in build mode (SPEC v10 Q11), standing 14 px clear of it as v9's do. Each drags
// one size; the shape shows the change through the shape drag store, and the release commits it, "Resize shape".
// v57 (SPEC v57 rule 16): and one both ways beside its foot for how far it is lifted, which is the card's Lift.
import { useMemo } from 'react'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { METRE_STEPS, type Point3 } from '../../scene/arrowMath'
import { ALWAYS, type HandleCrowd } from '../../scene/handleCrowd'
import { sizeText } from '../../scene/typedSize'
import { followWall } from './attach'
import { shapeCorners } from './geometry'
import { arrowValue, radiusAlong, resizedShape, shapeArrows, SIZE_RULE, type ShapeArrowName } from './resize'
import { endShapeDrag, previewShape, useShapeDrag } from './shapeDrag'
import { liftRange, ROUND_KINDS, setShapeLift } from './shapeRules'

/** v57: what each measures; a round one's is its diameter */
const WORDS: Record<ShapeArrowName, string> = { 'side:x+': 'Width', 'side:x-': 'Width', 'side:z+': 'Depth', 'side:z-': 'Depth', top: 'Height', radius: 'Across' }

/** v57: how far beside the shape's foot the lift arrow is, and how far over it on screen, as a column's */
const LIFT_ASIDE = 0.3
const LIFT_GAP_PX = 26

/** v57: beside a corner of its foot, where no other of its arrows stands, seen from above too; and the way off the shape there. */
function besideFoot(doc: HouseDoc, shape: FreeShape): { at: Point3; away: Point3 } {
  const corners = shapeCorners(doc, shape)
  const middle = corners.reduce((sum, { x, z }) => ({ x: sum.x + x / corners.length, z: sum.z + z / corners.length }), { x: 0, z: 0 })
  // The one at its own -x and +z: on a wall that is the wall's outer side.
  const corner = corners[4]
  const [dx, dz] = [corner.x - middle.x, corner.z - middle.z]
  const far = Math.hypot(dx, dz) || 1
  // A round one does not reach into its corners.
  const reach = (ROUND_KINDS.includes(shape.kind) ? far * Math.SQRT1_2 : far) + LIFT_ASIDE
  const away = { x: dx / far, y: 0, z: dz / far }
  return { at: { x: middle.x + away.x * reach, y: Math.min(...corners.map(({ y }) => y)), z: middle.z + away.z * reach }, away }
}

function LiftArrow({ shape, drawn, crowd }: { shape: FreeShape; drawn: FreeShape; crowd?: HandleCrowd }) {
  const doc = useHouse((s) => s.doc)
  const range = useMemo(() => liftRange(doc, { levelId: shape.levelId }), [doc, shape.levelId])
  const { at, away } = besideFoot(doc, drawn)
  return (
    <ArrowHandle
      name="lift"
      shape="double"
      crowd={crowd}
      at={at}
      direction={{ x: 0, y: 1, z: 0 }}
      gapPx={LIFT_GAP_PX}
      value={shape.lift}
      rule={{ ...range, ...METRE_STEPS }}
      format={sizeText}
      number={{ word: 'Lift', named: true, aside: away }}
      onDrag={(lift) => previewShape('resize', followWall(useHouse.getState().doc, { ...shape, lift }))}
      onEnd={(lift) => {
        // The card's own step ("Edit shape"), not the drag's.
        endShapeDrag(false)
        if (lift !== null) setShapeLift(shape.id, lift)
      }}
      label="Lift shape"
    />
  )
}

/** Mount it keyed by the shape, so a drag never carries over to another one. */
export function ShapeArrows({ shape, crowd }: { shape: FreeShape; crowd?: HandleCrowd }) {
  // While a drag is under way the arrows ride the shape as drawn; each pull still starts from the stored shape.
  const drawn = useShapeDrag((s) => (s.drag?.id === shape.id ? s.drag.shape : shape))
  const doc = useHouse((s) => s.doc)
  const { relation } = useLevelPlace(shape.levelId)
  if (relation === 'above') return null
  const arrows = shapeArrows(doc, drawn).map(({ name, at, direction }) => (
    <ArrowHandle
      key={name}
      crowd={crowd}
      rank={ALWAYS}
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
  return (
    <>
      {arrows}
      {/* What lies on a floor or a roof is as high as that. */}
      {shape.host ? null : <LiftArrow shape={shape} drawn={drawn} crowd={crowd} />}
    </>
  )
}
