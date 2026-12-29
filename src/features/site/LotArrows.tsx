// v57 (SPEC v57 rule 13): the lot's width and depth on its edges, while Garden is in the hand. It grows from its middle, by twice the pull.
import { useMemo, useState } from 'react'
import { COLOR_POP, LOT_MAX, LOT_STEP } from '../../core/constants'
import { lotOf, lotSquare } from '../../core/lot'
import { lotFloor } from '../../core/minLot'
import { useHouse } from '../../core/store'
import type { Lot } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { Line } from '../../scene/lines/Line'
import { sizeText } from '../../scene/typedSize'
import { lotSays, setLotSize } from './lotEdit'

/** over the grass and a street's sidewalk */
const LIFT = 0.04
const noRaycast = () => null

const SIDES = {
  w: { word: 'Lot width', label: 'Change lot width', direction: { x: 1, y: 0, z: 0 } },
  d: { word: 'Lot depth', label: 'Change lot depth', direction: { x: 0, y: 0, z: 1 } },
} as const

export function LotArrows() {
  const doc = useHouse((s) => s.doc)
  const lot = lotOf(doc)
  const least = useMemo(() => lotFloor(doc), [doc])
  // The lot itself, its street and the neighbours' gardens are built once, as it is let go: while it is pulled its edge shows where it goes.
  const [pulled, setPulled] = useState<Lot | null>(null)
  const { w, d } = pulled ?? lot
  const square = lotSquare({ lot: { w, d } })
  return (
    <>
      {pulled ? <Line points={[...square, square[0]].map(({ x, z }): [number, number, number] => [x, LIFT, z])} color={COLOR_POP} lineWidth={3} raycast={noRaycast} /> : null}
      {(['w', 'd'] as const).map((side) => (
        <ArrowHandle
          key={side}
          name={side === 'w' ? 'width' : 'depth'}
          at={{ x: side === 'w' ? w / 2 : 0, y: 0, z: side === 'd' ? d / 2 : 0 }}
          direction={SIDES[side].direction}
          gapPx={HANDLE_GAP_PX}
          value={lot[side]}
          valueAt={(along, start) => start + 2 * along}
          rule={{ min: least[side], max: LOT_MAX, step: LOT_STEP, fineStep: LOT_STEP }}
          format={sizeText}
          number={{ word: SIDES[side].word, named: true, text: (value) => lotSays(value, least[side]) }}
          onDrag={(value) => setPulled({ ...lot, [side]: value })}
          onEnd={(value) => {
            setPulled(null)
            if (value !== null) setLotSize({ [side]: value })
          }}
          label={SIDES[side].label}
        />
      ))}
    </>
  )
}
