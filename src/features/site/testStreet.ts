// v53: what the tests of the country streets lay out and measure.
import type { StreetSide, StreetStyle } from '../../core/types'
import { placed } from '../street/neighbours/neighbourGeometry'
import { everything } from '../street/neighbours/testHouse'
import type { Triangle } from '../street/neighbours/testFaces'
import { streetContext, type Box, type Street, type StreetLot } from './street'

export const LOTS = [{ w: 24, d: 24 }, { w: 14, d: 30 }, { w: 60, d: 60 }, { w: 40, d: 10 }, { w: 10, d: 10 }]
const SIDES: StreetSide[][] = [['top'], ['bottom', 'left'], ['top', 'right'], ['left', 'right'], ['top', 'bottom']]

/** Streets of one style round every size of lot, on every pair of sides. */
export const streetsOf = (style: StreetStyle) =>
  LOTS.flatMap((lot) => SIDES.map((sides, i) => ({ lot, street: streetContext(lot, { streets: sides, seed: 7 + i, wind: 0, style }), name: `${lot.w}x${lot.d} ${sides.join('+')}` })))

export const lotBox = ({ cx, cz, w, d, facing }: StreetLot): Box => {
  const [x, z] = facing % 180 === 0 ? [w / 2, d / 2] : [d / 2, w / 2]
  return { minX: cx - x, maxX: cx + x, minZ: cz - z, maxZ: cz + z }
}

/** The runs of a street, each its lots in order. */
export const runsOf = ({ lots }: Street): StreetLot[][] => lots.reduce<StreetLot[][]>((runs, lot) => (lot.index === 0 ? [...runs, [lot]] : [...runs.slice(0, -1), [...runs[runs.length - 1], lot]]), [])

/** Every triangle of the houses on these lots, in plan. */
export const inPlan = (lots: readonly StreetLot[]): Triangle[] =>
  lots.flatMap(({ neighbour, facing }) =>
    everything(neighbour!.house).map((t) => t.map(([u, y, v]) => {
      const [x, z] = placed({ ...neighbour!, facing }, u, v)
      return [x, y, z]
    }) as unknown as Triangle),
  )
