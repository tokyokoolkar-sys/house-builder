// The selected shape's size arrows in build mode (SPEC v10 Q11), standing 14 px clear of it as v9's do. Each drags
// one size; the shape shows the change through the shape drag store, and the release commits it, "Resize shape".
// v57 (SPEC v57 rules 16 and 26): and one both ways beside its foot for how far it is lifted; of several they stand on the last and size all.
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { METRE_STEPS, type Point3 } from '../../scene/arrowMath'
import { ALWAYS, type HandleCrowd } from '../../scene/handleCrowd'
import { commonReach, tidied } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
import { followWall } from './attach'
import { isLaid } from './flat'
import { shapeCorners } from './geometry'
import { aboutMiddle, arrowNames, arrowValue, radiusAlong, resizedShape, resizeShapes, shapeArrows, SIZE_RULE, type ShapeArrowName } from './resize'
import { drawnShape, endShapeDrag, previewShape, useShapeDrag } from './shapeDrag'
import { liftRange, ROUND_KINDS, setShapeLift } from './shapeRules'

/** v57: what each measures; a round one's is its diameter */
const WORDS: Record<ShapeArrowName, string> = {
  'side:x+': 'Width',
  'side:x-': 'Width',
  'side:z+': 'Depth',
  'side:z-': 'Depth',
  top: 'Height',
  radius: 'Across',
  wide: 'Width',
  deep: 'Depth',
  high: 'Height',
  across: 'Across',
}
/** an outline seen from above has no height */
const wordFor = (name: ShapeArrowName, shape: FreeShape) => (name === 'high' && isLaid(shape) ? 'Length' : WORDS[name])
/** v57: the new ones wait for those that were always there, and the lift for all */
const RANKS: Partial<Record<ShapeArrowName, number>> = { wide: 1, deep: 1, high: 1, across: 1 }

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

interface Of {
  /** the one the arrows stand on, and the others that go with it (SPEC v57 rule 26) */
  shape: FreeShape
  others: readonly FreeShape[]
  crowd?: HandleCrowd
}

function LiftArrow({ shape, others, drawn, crowd }: Of & { drawn: FreeShape }) {
  const doc = useHouse((s) => s.doc)
  // What lies on a floor or a roof is as high as that.
  const free = useMemo(() => [...others.filter(({ host }) => !host), shape], [others, shape])
  const own = useMemo(() => liftRange(doc, { levelId: shape.levelId }), [doc, shape.levelId])
  const reach = useMemo(() => commonReach(free.map((one) => ({ value: one.lift, ...liftRange(doc, one) }))), [doc, free])
  const ids = free.map(({ id }) => id)
  const by = (lift: number) => (one: number) => tidied(one + lift - shape.lift)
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
      rule={{ ...reach, ...METRE_STEPS }}
      format={sizeText}
      number={{
        word: 'Lift',
        named: true,
        aside: away,
        rule: { ...own, step: METRE_STEPS.fineStep },
        ...(others.length > 0 && { several: true, onType: (lift: number) => void setShapeLift(ids, lift) }),
      }}
      onDrag={(lift) => {
        const next = free.map((one) => followWall(useHouse.getState().doc, { ...one, lift: by(lift)(one.lift) }))
        previewShape('resize', next[next.length - 1], next.slice(0, -1))
      }}
      onEnd={(lift) => {
        // A step of its own ("Edit shape"), not the drag's.
        endShapeDrag(false)
        if (lift !== null) setShapeLift(ids, by(lift))
      }}
      label="Lift shape"
    />
  )
}

/** Mount it keyed by the shape, so a drag never carries over to another one. */
export function ShapeArrows({ shape, others, crowd }: Of) {
  // While a drag is under way the arrows ride the shape as drawn; each pull still starts from the stored shape.
  const drawn = useShapeDrag((s) => drawnShape(s.drag, shape))
  const doc = useHouse((s) => s.doc)
  const arrows = shapeArrows(doc, drawn).map(({ name, at, direction }) => {
    const value = arrowValue(shape, name)
    // The held one last; those without such a size stay as they are.
    const sized = [...others.filter((one) => arrowNames(one).includes(name)), shape]
    return (
      <ArrowHandle
        key={name}
        crowd={crowd}
        rank={RANKS[name] ?? ALWAYS}
        name={name}
        at={at}
        direction={direction}
        gapPx={HANDLE_GAP_PX}
        value={value}
        valueAt={aboutMiddle(shape, name) ? radiusAlong : undefined}
        rule={{ ...SIZE_RULE, ...commonReach(sized.map((one) => ({ ...SIZE_RULE, value: arrowValue(one, name) }))) }}
        format={sizeText}
        number={{
          word: wordFor(name, shape),
          rule: { ...SIZE_RULE, step: METRE_STEPS.fineStep },
          ...(others.length > 0 && { several: true, onType: (size: number) => void resizeShapes(sized.map(({ id }) => id), name, size) }),
        }}
        onDrag={(size) => {
          const now = useHouse.getState().doc
          const also: FreeShape[] = []
          for (const one of sized.slice(0, -1)) {
            const next = resizedShape(now, one, name, tidied(arrowValue(one, name) + size - value))
            if (typeof next === 'string') return next
            also.push(next)
          }
          const next = resizedShape(now, shape, name, size)
          if (typeof next === 'string') return next
          previewShape('resize', next, also)
        }}
        onEnd={(size) => endShapeDrag(size !== null)}
        label="Resize shape"
      />
    )
  })
  return (
    <>
      {arrows}
      {shape.host ? null : <LiftArrow shape={shape} others={others} drawn={drawn} crowd={crowd} />}
    </>
  )
}
