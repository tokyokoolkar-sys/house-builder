// v55 (SPEC v55 rules 38 to 42): what the strip offers for a new or a selected thing, which picture is framed, and what picking one
// does.
import { useMemo, useSyncExternalStore } from 'react'
import { shared, type Shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { say, takePart } from './barStore'
import type { BarThing } from './barThing'
import { partRecord, thingRecord } from './kinds'
import { everyOf } from './kinds/record'
import type { PartId } from './kinds/row'
import { picturesNow, type Picture, type Pictures } from './pictures'

export { STAYS_SCREEN } from '../railings/railingEdit'

/** What a picture stands for; the words are the kind's own. */
export type AnyLook = string

const nameOfLook = (pictures: readonly Picture<AnyLook>[], look: AnyLook) => pictures.find((picture) => picture.look === look)?.name

export const thingPictures = (doc: HouseDoc, { kind, id }: BarThing): readonly Picture<AnyLook>[] => thingRecord(kind)?.pictures?.all(doc, id) ?? []

/** How a thing looks now, or the last of several; null for one the house has no record of (a copy in a repeat) and a kind without pictures. */
export function thingLook(doc: HouseDoc, thing: BarThing): Shared<AnyLook | null> {
  const pictures = thingRecord(thing.kind)?.pictures
  return pictures ? shared(everyOf(thing), (id) => pictures.of(doc, id)) : { value: null, mixed: false }
}

/** Rule 39: a picture under "New ...": that is in the hand from now on, and what was placed stays as it is. */
export function pickNew(id: PartId, look: AnyLook): void {
  const strip = partRecord(id)?.strip
  if (!strip) return
  // First the part: what a picture arms may be another tool than the part's own.
  takePart(id)
  strip.pick(look)
  say(`${nameOfLook(picturesNow(strip.pictures), look)} in the hand`)
}

const never = () => () => {}

/** Those under "New ...", also where they come and go. */
export function usePictures(pictures: Pictures): readonly Picture<AnyLook>[] {
  const now = () => picturesNow(pictures)
  return useSyncExternalStore('subscribe' in pictures ? pictures.subscribe : never, now, now)
}

/** The framed one is taken away; a screen reader hears which. */
export function removeNew(id: PartId, look: AnyLook): void {
  const strip = partRecord(id)?.strip
  if (!strip?.remove) return
  const name = nameOfLook(picturesNow(strip.pictures), look)
  strip.remove(look)
  say(`${name} deleted`)
}

/** Why no picture can change it, when that is so of every one of them. */
export function boundThing(doc: HouseDoc, thing: BarThing): string | null {
  const bound = thingRecord(thing.kind)?.pictures?.bound
  if (!bound) return null
  const reasons = everyOf(thing).map((id) => bound(doc, id))
  return reasons.includes(null) ? null : reasons[0]
}

/** Rule 39: a picture under "Change this ...": one commit, or a toast that says why not; none for what is as another part makes it. */
export function pickChange(thing: BarThing, look: AnyLook): void {
  const { doc } = useHouse.getState()
  if (boundThing(doc, thing)) return
  thingRecord(thing.kind)?.pictures?.pick(everyOf(thing), look)
  if (useHouse.getState().doc !== doc) say(`Changed to ${nameOfLook(thingPictures(doc, thing), look)}`)
}

/**
 * The pictures a selected thing cannot take, and the line that says why; of several those that none of them can. Asked once for
 * each state of the house, by the open strip alone.
 */
export function useRefused(thing: BarThing | null): { looks: readonly AnyLook[]; says: string } | null {
  const doc = useHouse((s) => s.doc)
  return useMemo(() => {
    if (!thing) return null
    const bound = boundThing(doc, thing)
    if (bound) return { looks: thingPictures(doc, thing).map(({ look }) => look), says: bound }
    const refused = thingRecord(thing.kind)?.pictures?.refused
    const each: { looks: readonly AnyLook[]; says: string }[] = []
    for (const id of everyOf(thing)) {
      const own = refused?.(doc, id)
      if (!own) return null
      each.push(own)
    }
    const looks = each[0].looks.filter((look) => each.every((own) => own.looks.includes(look)))
    return looks.length > 0 ? { looks, says: each[0].says } : null
  }, [doc, thing])
}
