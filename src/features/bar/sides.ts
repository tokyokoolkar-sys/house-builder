// v57 (SPEC v57 rule 19): a wall's colour is that of the side one sees. The camera draws nothing anew: each frame only asks which side
// that is, and the bar hears of it when it is another.
import type { HouseDoc, Id } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { useBar } from './barState'
import type { BarThing } from './barThing'
import { thingRecord } from './kinds'
import { everyOf } from './kinds/record'

const NONE: Readonly<Record<Id, string>> = {}

/** BarTracker's, every frame. */
export function seeSides(doc: HouseDoc, thing: BarThing | null, eye: Point3): void {
  const { sides } = useBar.getState()
  const sideOf = thingRecord(thing?.kind)?.sideOf
  if (!thing || !sideOf) {
    if (sides !== NONE && Object.keys(sides).length > 0) useBar.setState({ sides: NONE })
    return
  }
  const ids = everyOf(thing)
  const now = Object.fromEntries(ids.map((id) => [id, sideOf(doc, id, eye, sides[id])]))
  if (Object.keys(sides).length !== ids.length || ids.some((id) => sides[id] !== now[id])) useBar.setState({ sides: now })
}
