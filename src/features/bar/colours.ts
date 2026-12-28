// v55 (SPEC v55 rule 44): the colours a thing has, for the bar's round swatches.
import { railingPart, railingRailPart, railingToolPart, railingToolRailPart, stairFramePart, stairPart, type FinishPart } from '../../core/finishEdit'
import type { HouseDoc } from '../../core/types'
import { stairStyleOf } from '../stairStyles/layout'
import type { BarThing } from './barThing'

export interface Colour {
  menu: 'wood' | 'frame'
  /** what wears it */
  label: string
  part: FinishPart
}

/** Its wood and its frame in a style, one in Plain; none for a screen, whose pattern is its own, nor for an opening without a railing. */
export function coloursOf(doc: HouseDoc, { kind, id }: Pick<BarThing, 'kind' | 'id'>): Colour[] {
  if (kind === 'stair') {
    const stair = Object.hasOwn(doc.stairs, id) ? doc.stairs[id] : undefined
    if (!stair) return []
    if (!stairStyleOf(stair)) return [{ menu: 'wood', label: 'Stair', part: stairPart(id) }]
    return [
      { menu: 'wood', label: 'Steps and handrail', part: stairPart(id) },
      { menu: 'frame', label: 'Frame', part: stairFramePart(id) },
    ]
  }
  const railing = kind === 'railing' && Object.hasOwn(doc.railings, id) ? doc.railings[id] : undefined
  const hole = kind === 'void' && Object.hasOwn(doc.voids, id) ? doc.voids[id] : undefined
  if (railing ? railing.kind === 'screen' : !hole?.railing) return []
  const [frame, rail] = railing ? [railingToolPart(id), railingToolRailPart(id)] : [railingPart(id), railingRailPart(id)]
  if (!(railing ? railing.style : hole?.railingStyle)) return [{ menu: 'frame', label: 'Railing', part: frame }]
  return [
    { menu: 'wood', label: 'Handrail', part: rail },
    { menu: 'frame', label: 'Frame', part: frame },
  ]
}
