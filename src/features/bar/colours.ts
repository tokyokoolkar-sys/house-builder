// v55 (SPEC v55 rule 44): the colours a thing has, for the bar's round swatches; (SPEC v57 rule 25) several have them together.
import { partsAsOne, type FinishPart } from '../../core/finishEdit'
import type { HouseDoc, Id } from '../../core/types'
import type { BarThing } from './barThing'
import { thingRecord } from './kinds'
import type { Colour, ColourSide } from './kinds/record'
import { THIS_SIDE, OTHER_SIDE } from './sideNames'

/** One picker for the same colour of several: it shows the last one's, and a pick is given to each by itself (FinishPart.each). */
function together(colours: readonly Colour[]): SharedColour {
  const parts = colours.map(({ part }) => part)
  return { ...colours[colours.length - 1], part: partsAsOne(parts), parts, sides: sidesTogether(colours) }
}

/** The outsides as one and the insides as one, where all of them have those; else the sides one sees and the others. */
function sidesTogether(colours: readonly Colour[]): Colour['sides'] {
  const all = colours.flatMap(({ sides }) => (sides ? [sides] : []))
  if (all.length === 0) return undefined
  const [first, second] = all[all.length - 1]
  const alike = all.every(([one, other]) => one.label === first.label && other.label === second.label)
  const as = (label: string, seen: boolean, of: (sides: readonly ColourSide[]) => ColourSide): ColourSide => ({ label, seen, part: partsAsOne(all.map((sides) => of(sides).part)) })
  if (alike) return [as(first.label, first.seen, ([one]) => one), as(second.label, second.seen, ([, other]) => other)]
  return [as(THIS_SIDE, true, (sides) => sides.find(({ seen }) => seen)!), as(OTHER_SIDE, false, (sides) => sides.find(({ seen }) => !seen)!)]
}

/** `parts`: each one's own, where several share it. */
export interface SharedColour extends Colour {
  parts?: readonly FinishPart[]
}

/** `sides`: the side one sees of each, for a kind whose colours go by that (sides.ts). */
export function coloursOf(doc: HouseDoc, { kind, id, ids }: Pick<BarThing, 'kind' | 'id' | 'ids'>, sides: Readonly<Record<Id, string>>): SharedColour[] {
  const colours = thingRecord(kind)?.colours
  if (!colours) return []
  if (!ids) return colours(doc, id, sides[id])
  const all = ids.flatMap((one) => colours(doc, one, sides[one]))
  return [...new Set(all.map(({ menu }) => menu))].map((menu) => together(all.filter((colour) => colour.menu === menu)))
}
