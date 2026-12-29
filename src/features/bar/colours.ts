// v55 (SPEC v55 rule 44): the colours a thing has, for the bar's round swatches; (SPEC v57 rule 25) several have them together.
import { shared } from '../../core/editEach'
import type { FinishPart } from '../../core/finishEdit'
import type { HouseDoc, Id } from '../../core/types'
import type { BarThing } from './barThing'
import { thingRecord } from './kinds'
import type { Colour } from './kinds/record'

/** One picker for the same colour of several: it shows the last one's, and a pick gives all of them what it then shows. */
function together(colours: readonly Colour[]): SharedColour {
  const last = colours[colours.length - 1]
  const parts = colours.map(({ part }) => part).filter(({ family }) => family === last.part.family)
  const part: FinishPart = {
    ...last.part,
    write: (draft, finish) => parts.forEach((one) => one.write(draft, finish)),
    unset: (doc) => parts.some((one) => one.unset?.(doc) === true),
    mixed: (doc) => parts.some((one) => one.mixed?.(doc) === true) || shared(parts, (one) => one.read(doc)).mixed,
  }
  return { ...last, part, parts }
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
