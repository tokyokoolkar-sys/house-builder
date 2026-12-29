// v57 (SPEC v57 rules 16 and 18): the size arrows of the held dormer: its width at both sides, of which the one that is pulled moves and
// the one across stays, and its front's height on the front's top. Where it no longer fits is asked of the same check as the ball that
// moves it and the card's fields, and said in their words.
import type { Dormer, RoofShape } from '../../core/types'
import type { HandleCrowd } from '../../scene/handleCrowd'
import { facesNow, withDormer } from './dormerEdit'
import { DORMER_MISFIT, dormerPoint, type DormerShape } from './dormers'
import { DORMER_FRONT_RULE, DORMER_WIDTH_RULE, metres } from './fields'
import { RoofArrow } from './RoofHandles'

const UP = { x: 0, y: 1, z: 0 }
/** which stay where two come too close (SPEC v55 rule 32); the ball, which was always there, waits for neither */
const RANK = { front: 1, side: 0 }

const SIDES = [
  { name: 'left', way: 1 },
  { name: 'right', way: -1 },
] as const

/** `dormer` and `shape` as they are drawn; `roof` as it is stored. */
export function DormerArrows({ roof, dormer, shape, crowd }: { roof: RoofShape; dormer: Dormer; shape: DormerShape; crowd: HandleCrowd }) {
  /** The roof with this dormer changed from what it was as the drag began, or why not. */
  const changed = (change: (was: Dormer) => Partial<Dormer>) => (from: RoofShape): RoofShape | string => {
    const was = from.dormers?.find(({ id }) => id === dormer.id)
    return (was && withDormer(from, { ...was, ...change(was) }, facesNow(from))) ?? DORMER_MISFIT
  }
  const { side } = shape
  const middle = (shape.foot + shape.eave) / 2
  return (
    <>
      {SIDES.map(({ name, way }) => {
        const edge = dormerPoint(dormer, shape, 0, (way * dormer.width) / 2)
        return (
          <RoofArrow
            key={name}
            roof={roof}
            name={`dormer-width:${name}`}
            crowd={crowd}
            rank={RANK.side}
            spec={{ at: { x: edge.x, y: middle, z: edge.z }, direction: { x: way * side.x, y: 0, z: way * side.z } }}
            value={dormer.width}
            rule={DORMER_WIDTH_RULE}
            format={metres}
            number={{ word: 'Width' }}
            label="Change dormer width"
            apply={(from, width) =>
              changed((was) => {
                const by = (way * (width - was.width)) / 2
                return { width, at: { x: was.at.x + side.x * by, z: was.at.z + side.z * by } }
              })(from)
            }
          />
        )
      })}
      <RoofArrow
        roof={roof}
        name="dormer-front"
        crowd={crowd}
        rank={RANK.front}
        spec={{ at: { x: dormer.at.x, y: shape.eave, z: dormer.at.z }, direction: UP }}
        value={dormer.frontHeight}
        rule={DORMER_FRONT_RULE}
        format={metres}
        // Seen from above it stands before the front.
        number={{ word: 'Front height', aside: { x: -shape.back.x, y: 0, z: -shape.back.z } }}
        label="Change dormer front height"
        apply={(from, frontHeight) => changed(() => ({ frontHeight }))(from)}
      />
    </>
  )
}
