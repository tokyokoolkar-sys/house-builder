// The house as it is shown (SPEC v12): the stored doc plus what is worked out from it, such as a repeat's copies.
// Writes always go to the stored doc (useHouse's `doc`, through commit); the view is only ever read. A house
// with no repeats is shown as it is stored: the view is the same object.
import { expandAfter } from '../features/repeat/expand'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { isPublished, publish, restOf } from './untouched'
export { VIRTUAL_MARK, virtualId, virtualOf } from './virtual'

/** Each house's view, and what stood for its rest then: a view made while the house was being changed is not the view of the house it became (startAnew). */
const views = new WeakMap<HouseDoc, { rest: object; view: HouseDoc }>()
/** The house last shown with its copies: one that is published, never the working copy a change reads as it goes. */
let last: { doc: HouseDoc; view: HouseDoc } | null = null

/** The house as shown; worked out once per stored doc. */
export function houseView(doc: HouseDoc): HouseDoc {
  if (Object.keys(doc.repeats).length === 0) return doc
  const rest = restOf(doc)
  const kept = views.get(doc)
  if (kept?.rest === rest) return kept.view
  const published = useHouse.getState().doc === doc
  const view = expandAfter(published ? last : null, doc)
  views.set(doc, { rest, view })
  if (isPublished(doc)) publish(view)
  if (published) last = { doc, view }
  return view
}

/** The same for a house that may be a working copy: worked out each time and kept for nobody, as the house may change before the next reading. */
export const viewNow = (doc: HouseDoc): HouseDoc => (isPublished(doc) ? houseView(doc) : expandAfter(null, doc))

/** Like useHouse, but over the house as shown. For drawing only: tools that change the house read useHouse. */
export const useView = <T>(selector: (view: HouseDoc) => T): T => useHouse((s) => selector(houseView(s.doc)))
