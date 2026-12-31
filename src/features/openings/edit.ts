// The commits that change openings already on a wall, one or several at once.
// The bar and the handles go through here, so every refusal says why in the same words.
import { editEach, listOf, patched, refusedText, type Given, type Ids } from '../../core/editEach'
import { glassFixed, glazingOf, leavesOf, swings } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { Glass, GlassUnit, HouseDoc, Id, Opening, OpeningDepth, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { glassOfItem, sameGlass } from '../glass/glassModel'
import { isThin, sameUnit } from '../glass/glassUnit'
import { openingsAs, placedOf, type Ask } from './changed'
import { chainOf } from './corner'
import { rememberUnit } from './lastUnit'
import { pictured, swung as swungAs, type OpeningLook } from './openingLook'
import { labelOf, specProblem } from './placement'
import type { Placed } from './resize'
import { cardPatch } from './spec'

export { placedOf, resizedOpening, samePlaced } from './changed'

/** One commit for all that `ask` changes, or none; one toast says why those stay as they were that cannot be so. */
export function changeOpenings(verb: 'Edit' | 'Resize', ids: Ids, ask: Ask): void {
  const { doc, commit } = useHouse.getState()
  const all = listOf(ids)
  const { openings, refused } = openingsAs(doc, all, ask)
  if (openings.length > 0) {
    // By the one it was asked of: the others of its corner window come after it.
    const what = all.length > 1 ? 'doors and windows' : labelOf(doc, openings[0]).toLowerCase()
    commit(`${verb} ${what}`, (draft) => {
      for (const opening of openings) draft.openings[opening.id] = structuredClone(opening)
    })
  }
  // Of different reasons that of the one selected last: on it the number stands, and it is what the bar is of.
  if (refused.size > 0) useUI.getState().toast(refusedText([...refused.values()], all.length, refused.get(all[all.length - 1])))
}

/** Another spec for one, its centre where it is. */
export function editOpening(id: Id, spec: OpeningSpec): void {
  changeOpenings('Edit', id, ({ offset }) => ({ spec, offset }))
}

/** One of More's changes to each (cardPatch): its centre stays where it is. */
export function patchOpenings(ids: Ids, patch: Partial<OpeningSpec> | ((own: OpeningSpec) => Partial<OpeningSpec>)): void {
  let said: string | null = null
  changeOpenings('Edit', ids, (own) => {
    const { spec, offset } = placedOf(own)
    const asked = cardPatch(spec, typeof patch === 'function' ? patch(spec) : patch)
    // A door asked to be round is refused; a round window made a door is a rectangle from then on, and that is said.
    if (asked.toast && asked.spec === spec) return asked.toast
    said ??= asked.toast
    return { spec: asked.spec, offset }
  })
  if (said) useUI.getState().toast(said)
}

/** SPEC v57 rule 9: what each becomes when another picture is picked for it. */
export function pictureOpenings(ids: Ids, look: OpeningLook): void {
  changeOpenings('Edit', ids, (own, doc) => pictured(doc, own, look))
}

/**
 * The glass of a selected opening (SPEC v21 rule U1): one commit, "Glass", or none when it is the same. Of several, each that has glass.
 * v57 (SPEC v57 rule 49): blocks set to swing that are made clear again where no glass door may stand stay the fixed window they were.
 */
export function editOpeningGlass(ids: Ids, glass: Given<Glass>): void {
  const problem = (doc: HouseDoc, one: Opening) => specProblem(doc, one.wallId, one, one.offset, one.id)
  editEach('Glass', 'opening', ids, (own, doc) => {
    const now = glassOfItem(own)
    const next = typeof glass === 'function' ? glass(now) : glass
    if (sameGlass(now, next)) return own
    const asked: Opening = { ...own, glass: { ...next } }
    return swings(asked) && !swings(own) && problem(doc, asked) && !problem(doc, own) ? { ...asked, glazing: 'fixed' } : asked
  })
}

/**
 * v34 (SPEC v34 rules 8, 9): a thickness picked for the selected opening: one commit, "Glass thickness", or none when
 * it is the same. Thin is the absent field, as in every old save. The pick is what the tool gives the next opening. A
 * corner window's twin takes the same unit, so their layers meet at the mitre (rule 10); v44: the whole chain (SPEC v44 F6).
 */
export function editOpeningUnit(ids: Ids, unit: GlassUnit): void {
  rememberUnit(unit)
  const { doc } = useHouse.getState()
  const all = [...new Set(listOf(ids).flatMap((id) => chainOf(doc, id)))]
  editEach('Glass thickness', 'opening', all, (own) => (sameUnit(own.unit, unit) ? own : patched(own, { unit: isThin(unit) ? undefined : { ...unit } })))
}

/**
 * v25 (SPEC V9): how the glass of the selected opening opens. Sliding and Fixed are one commit, "Edit opening", never refused: the
 * value the default already gives (glass with no glazing set) leaves the field out, so old text stays the same. v57 (SPEC v57 rule 54):
 * Swinging is refused where it would not come out as a glass door, and from there Sliding has as many panels as its picture has. Fixed
 * is said of blocks that were set to swing, so that they are no door again in clear glass.
 */
export function editOpeningGlazing(ids: Ids, glazing: NonNullable<Opening['glazing']>): void {
  if (glazing === 'hinged') return changeOpenings('Edit', ids, (own, doc) => swungAs(doc, own))
  editEach('Edit opening', 'opening', ids, (own) => {
    const swung = own.glazing === 'hinged'
    if (glazingOf(own) === glazing && !swung) return own
    const fixedByDefault = glassFixed({ fill: own.fill, glass: own.glass })
    const panes = swung && glazing === 'sliding' ? { across: leavesOf(own.width), down: own.panes.down } : own.panes
    const unsaid = glazing === 'fixed' ? fixedByDefault && !swung : !fixedByDefault
    return patched(own, { panes, glazing: unsaid ? undefined : glazing })
  })
}

/** A change of depth of the selected opening (SPEC v12 rule 12): one commit, or none when it is the same. */
export function setOpeningDepth(ids: Ids, depth: OpeningDepth | ((own: Opening) => OpeningDepth)): void {
  editEach('Depth', 'opening', ids, (own) => {
    const next = typeof depth === 'function' ? depth(own) : depth
    // Middle is the absent field, as it was before v12.
    return (own.depth ?? 'middle') === next ? own : patched(own, { depth: next === 'middle' ? undefined : next })
  })
}

/** The release of a resize handle. */
export function resizeOpening(id: Id, next: Placed): void {
  changeOpenings('Resize', id, () => next)
}
