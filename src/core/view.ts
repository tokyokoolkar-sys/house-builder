// The house as it is shown (SPEC v12): the stored doc plus what is worked out from it, such as a repeat's copies.
// Writes always go to the stored doc (useHouse's `doc`, through commit); the view is only ever read. A house
// with no repeats is shown as it is stored: the view is the same object.
import { expandAfter } from '../features/repeat/expand'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { isPublished, publish } from './untouched'
export { VIRTUAL_MARK, virtualId, virtualOf } from './virtual'

const views = new WeakMap<HouseDoc, HouseDoc>()
/** The house last shown with its copies: one that is published, never the working copy a change reads as it goes. */
let last: { doc: HouseDoc; view: HouseDoc } | null = null

/** The house as shown; worked out once per stored doc. */
export function houseView(doc: HouseDoc): HouseDoc {
  if (Object.keys(doc.repeats).length === 0) return doc
  let view = views.get(doc)
  if (!view) {
    const published = useHouse.getState().doc === doc
    view = expandAfter(published ? last : null, doc)
    views.set(doc, view)
    if (isPublished(doc)) publish(view)
    if (published) last = { doc, view }
  }
  return view
}

/** Like useHouse, but over the house as shown. For drawing only: tools that change the house read useHouse. */
export const useView = <T>(selector: (view: HouseDoc) => T): T => useHouse((s) => selector(houseView(s.doc)))
