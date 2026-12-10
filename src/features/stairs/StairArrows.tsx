// The selected stair's two side arrows (SPEC v7 Q2): one out from the middle of each long side. Pulling a side
// widens the stair on that side only (the other stays put, so the foot's middle moves by half the change).
// The drag shows through the stair drag store; one commit on release, through the stair rules.
import { STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { bottomOf, stairRise, useLevelPlace } from '../../core/levels'
import { STAIR_TREAD } from '../../core/constants'
import { stairDirection, stairPlan } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { endStairDrag, previewStair, useStairDrag } from './stairDrag'
import { editStairSide, widenSide, type StairSide } from './stairEdit'
import { STAIR_REFUSED, stairProblem } from './stairRules'

/** Mounted under the select tool only, keyed by stair so a drag never carries over to another. */
export function StairArrows({ stair }: { stair: Stair }) {
  // While an arrow is dragged, the arrows go with the dragged stair.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  const { base, relation } = useLevelPlace(stair.levelId)
  // v13: the stair's own rise, from its bottom.
  const climb = useHouse((s) => stairRise(s.doc, drawn))
  const bottom = base + bottomOf(drawn)
  // v12: beside the first flight; a spiral has none, and takes its width from the card.
  const first = stairPlan(drawn, climb).flights[0]
  if (relation !== 'active' || !first) return null
  const along = stairDirection(drawn.dir)
  const right = { x: -along.z, y: 0, z: along.x }
  const length = (first.risers - 1) * STAIR_TREAD

  const arrow = (side: StairSide, sign: 1 | -1) => (
    <ArrowHandle
      name={side}
      at={{
        x: drawn.at.x + along.x * (length / 2) + right.x * sign * (drawn.width / 2),
        y: bottom + climb / 2,
        z: drawn.at.z + along.z * (length / 2) + right.z * sign * (drawn.width / 2),
      }}
      direction={{ x: right.x * sign, y: 0, z: right.z * sign }}
      value={stair.width}
      rule={{ min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX, ...METRE_STEPS }}
      format={formatMetres}
      onDrag={(width) => {
        const next: Stair = { ...stair, ...widenSide(stair, side, width) }
        if (stairProblem(useHouse.getState().doc, next)) return STAIR_REFUSED
        previewStair(next)
      }}
      onEnd={(width) => {
        endStairDrag(false)
        if (width !== null) editStairSide(stair.id, side, width)
      }}
      label={`Change stair ${side} side`}
    />
  )
  return (
    <>
      {arrow('right', 1)}
      {arrow('left', -1)}
    </>
  )
}
