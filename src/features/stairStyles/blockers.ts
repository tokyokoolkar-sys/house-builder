// v55 (SPEC v55 rule 18): what of a styled stair's railing stops the walker, as upright boxes: its posts, blocks and upright
// pieces, and under every rail one thin body as wide as the rail. Nothing here reaches past the band its style takes of the
// stair's width, so the walkway of 0.51 m stays free.
import { HANDRAIL_HEIGHT, WALKER_RADIUS } from '../../core/constants'
import { formsOf, type Sizes } from './drawRailing'
import type { Spot } from './forms'
import { along, lengthOf, type Railing } from './legs'
import { plus, rightOf, type P2 } from './parts'

export interface Blocker {
  outline: P2[]
  bottom: number
  top: number
}

function corners({ middle, dir, half: [a, b] }: Spot): P2[] {
  const right = rightOf(dir)
  return [
    [a, b],
    [-a, b],
    [-a, -b],
    [a, -b],
  ].map(([x, z]) => plus(plus(middle, dir, x), right, z))
}

/** With its corners cut, as an eight-sided post: whoever turns round one at a landing slides past it. */
function rounded(spot: Spot): P2[] {
  const [a, b] = spot.half
  const c = Math.min(a, b) * (2 - Math.SQRT2)
  const right = rightOf(spot.dir)
  return [
    [a, b - c],
    [a - c, b],
    [c - a, b],
    [-a, b - c],
    [-a, c - b],
    [c - a, -b],
    [a - c, -b],
    [a, c - b],
  ].map(([x, z]) => plus(plus(spot.middle, spot.dir, x), right, z))
}

/** The stair's own; what stands round its hole is read from the hole's edge (walk/meets). */
export function railingBlockers(railing: Railing, sizes: Sizes): Blocker[] {
  const { forms, starts } = formsOf(railing, sizes)
  const blockers: Blocker[] = []
  railing.legs.forEach((leg, i) => {
    if (leg.owner !== 'stair') return
    const length = lengthOf(leg.line)
    const [from, to] = [starts[i][0].rail, length - starts[i][1].rail]
    // Across the inside of a half turn: nobody fits between the two posts it joins.
    const link = leg.on.kind === 'landing' && [0, 1].every((end) => railing.joints.some((joint, j) => forms[j].form !== 'open' && forms[j].form !== 'wall' && joint.ends.some((at) => at.leg === i && at.end === end)))
    if (to - from < 1e-6 || (link && length < 2 * WALKER_RADIUS)) return
    const half = sizes('stair').rail.width / 2
    // A sloped rail in boxes a step long: one along all of it would hang far below its upper end, over the head of whoever walks
    // under that flight.
    const boxes = leg.on.kind === 'steps' ? Math.max(1, Math.round((to - from) / leg.on.flight.going)) : 1
    const y = (d: number) => leg.y[0] + ((leg.y[1] - leg.y[0]) * d) / length
    for (let k = 0; k < boxes; k++) {
      const [a, b] = [from + ((to - from) * k) / boxes, from + ((to - from) * (k + 1)) / boxes]
      const { at, dir } = along(leg.line, (a + b) / 2)
      blockers.push({ outline: corners({ middle: at, dir, half: [(b - a) / 2, half] }), bottom: Math.min(y(a), y(b)) - HANDRAIL_HEIGHT, top: Math.max(y(a), y(b)) })
    }
  })
  forms.forEach((form, i) => {
    if (railing.joints[i].owner !== 'stair') return
    if (form.form === 'post' || form.form === 'upright' || form.form === 'block') blockers.push({ outline: rounded(form.spot), bottom: form.foot, top: form.top })
  })
  return blockers
}
