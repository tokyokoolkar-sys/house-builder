// The commits that change an opening already on a wall, and the opening tool's own spec.
// The cards and the resize handles go through here, so every refusal says why in the same words.
import { DEFAULT_FINISH } from '../../core/finishes'
import { sameFinish } from '../catalog/catalogRules'
import { currentLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Glass, GlassUnit, HouseDoc, Id, Opening, OpeningDepth, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { overLimit } from './limit'
import { FILL_LABELS, sizeProblem, specProblem } from './placement'
import type { Placed } from './resize'
import { pairOf, worldSill } from './corner'
import { cornerWindow } from './cornerWindow'
import { rounded } from './spec'
import { glassOfItem, sameGlass } from '../glass/glassModel'
import { glassFixed } from '../../core/openingShape'
import { isThin, sameUnit } from '../glass/glassUnit'
import { rememberUnit } from './lastUnit'

/** An opening's size and place, without the rest of it. */
export function placedOf({ width, height, sill, fill, style, panes, offset, shape, rise }: Opening): Placed {
  const spec: OpeningSpec = { width, height, sill, fill, style, panes }
  // v16: only a shaped opening carries its shape, so a rectangle reads as it did before.
  if (shape !== undefined) spec.shape = shape
  if (rise !== undefined) spec.rise = rise
  return { spec, offset }
}

export function samePlaced(a: Placed, b: Placed): boolean {
  const key = ({ spec: s, offset }: Placed) =>
    [offset, s.width, s.height, s.sill, s.fill, s.style, s.panes.across, s.panes.down, s.shape ?? 'rect', s.rise ?? ''].join()
  return key(a) === key(b)
}

/**
 * Why this opening cannot become `next`, as a toast says it, or null when it can. Red already (a later
 * change put a slab over it): it may be brought down step by step, or edited in place without rising,
 * rather than only in one jump under the limit. In place: the new span holds the old one or lies
 * within it (a side handle moves the centre); a move does not.
 */
export function placedProblem(doc: HouseDoc, id: Id, next: Placed): string | null {
  const opening = doc.openings[id]
  if (!opening) return null
  const span = (offset: number, width: number) => [offset - width / 2, offset + width / 2]
  const [s0, e0] = span(opening.offset, opening.width)
  const [s1, e1] = span(next.offset, next.spec.width)
  const inPlace = (s1 <= s0 + 1e-9 && e1 >= e0 - 1e-9) || (s1 >= s0 - 1e-9 && e1 <= e0 + 1e-9)
  const keptTop = overLimit(doc, opening) !== null && inPlace ? opening.sill + opening.height : 0
  return specProblem(doc, opening.wallId, next.spec, next.offset, id, keptTop)
}

/** One commit, or none: nothing changed, or the rules refuse it and a toast says why. */
function change(verb: 'Edit' | 'Resize', id: Id, next: Placed): void {
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || samePlaced(placedOf(opening), next)) return
  const problem = placedProblem(doc, id, next)
  if (problem) return useUI.getState().toast(problem)
  // v16: a corner window's sill and head are one: the twin takes the same world change (SPEC v16 rule 11).
  const twin = twinFollowing(doc, id, next)
  if (twin && 'error' in twin) return useUI.getState().toast(twin.error)
  // A window whose style flips between classic and modern takes the new style's default frame, but only
  // while its frame is still the old style's default: a frame the user chose stays.
  const restyled = next.spec.fill === 'glass' && next.spec.style !== opening.style
  const oldDefault = DEFAULT_FINISH.frame(opening.style)
  // v40: a textured frame is one the user chose (sameFinish compares the texture too).
  const keepsDefault = sameFinish(opening.frame, oldDefault)
  commit(`${verb} ${FILL_LABELS[next.spec.fill].toLowerCase()}`, (draft) => {
    Object.assign(draft.openings[id], structuredClone(next.spec), { offset: next.offset })
    // v16: a spec that is a rectangle again, or no longer an arch, drops the fields it no longer has.
    if (next.spec.shape === undefined) delete draft.openings[id].shape
    if (next.spec.rise === undefined) delete draft.openings[id].rise
    if (restyled && keepsDefault) draft.openings[id].frame = DEFAULT_FINISH.frame(next.spec.style)
    if (twin) Object.assign(draft.openings[twin.id], { sill: twin.sill, height: twin.height })
  })
}

/**
 * The twin of a corner window whose sill or height `next` changes, moved to the same world sill and height; or why
 * it cannot follow; or null when the opening is in no pair or keeps its heights.
 */
export function twinFollowing(doc: HouseDoc, id: Id, next: Placed): { id: Id; sill: number; height: number } | { error: string } | null {
  const opening = doc.openings[id]
  const paired = opening ? pairOf(doc, id) : null
  if (!paired || (next.spec.sill === opening.sill && next.spec.height === opening.height)) return null
  const { own, twin } = paired
  const sill = rounded(next.spec.sill + worldSill(doc, own.wall, 0) - worldSill(doc, twin.wall, 0))
  const spec = { ...placedOf(twin.opening).spec, sill, height: next.spec.height }
  const problem = placedProblem(doc, twin.opening.id, { spec, offset: twin.opening.offset })
  return problem ? { error: problem } : { id: twin.opening.id, sill, height: next.spec.height }
}

/** The "Corner" button (SPEC v16 rule 11): one commit "Corner window", or a toast saying why not. */
export function makeCornerWindow(id: Id): void {
  const { doc, commit } = useHouse.getState()
  const made = cornerWindow(doc, id)
  if ('error' in made) return useUI.getState().toast(made.error)
  commit('Corner window', (draft) => {
    draft.openings[id] = structuredClone(made.opening)
    draft.openings[made.twin.id] = structuredClone(made.twin)
  })
}

/** A change from the selected opening's card. The centre stays where it is. */
export function editOpening(id: Id, spec: OpeningSpec): void {
  const opening = useHouse.getState().doc.openings[id]
  if (opening) change('Edit', id, { spec, offset: opening.offset })
}

/** The glass of a selected opening (SPEC v21 rule U1): one commit, "Glass", or none when it is the same. */
export function editOpeningGlass(id: Id, glass: Glass): void {
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || sameGlass(glassOfItem(opening), glass)) return
  commit('Glass', (draft) => void (draft.openings[id].glass = { ...glass }))
}

/**
 * v34 (SPEC v34 rules 8, 9): a thickness picked on the selected opening's card: one commit, "Glass thickness", or none when
 * it is the same. Thin is the absent field, as in every old save. The pick is what the tool gives the next opening. A
 * corner window's twin takes the same unit, so their layers meet at the mitre (rule 10).
 */
export function editOpeningUnit(id: Id, unit: GlassUnit): void {
  rememberUnit(unit)
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening) return
  const twin = pairOf(doc, id)?.twin.opening
  const ids = [id, ...(twin ? [twin.id] : [])].filter((each) => !sameUnit(doc.openings[each].unit, unit))
  if (ids.length === 0) return
  commit('Glass thickness', (draft) => {
    for (const each of ids) {
      if (isThin(unit)) delete draft.openings[each].unit
      else draft.openings[each].unit = { ...unit }
    }
  })
}

/**
 * v25 (SPEC V9): the Sliding | Fixed choice on the selected opening's card. One commit, "Edit opening", never refused:
 * the value the default already gives (glass with no glazing set) leaves the field out, so old text stays the same.
 */
export function editOpeningGlazing(id: Id, glazing: 'fixed' | 'sliding'): void {
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || glassFixed(opening) === (glazing === 'fixed')) return
  const fixedByDefault = glassFixed({ fill: opening.fill, glass: opening.glass })
  commit('Edit opening', (draft) => {
    if ((glazing === 'fixed') === fixedByDefault) delete draft.openings[id].glazing
    else draft.openings[id].glazing = glazing
  })
}

/** A change of depth from the selected opening's card (SPEC v12 rule 12): one commit, or none when it is the same. */
export function setOpeningDepth(id: Id, depth: OpeningDepth): void {
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || (opening.depth ?? 'middle') === depth) return
  commit('Depth', (draft) => {
    // Middle is the absent field, as it was before v12.
    if (depth === 'middle') delete draft.openings[id].depth
    else draft.openings[id].depth = depth
  })
}

/** The release of a resize handle. */
export function resizeOpening(id: Id, next: Placed): void {
  change('Resize', id, next)
}

/**
 * A change from the opening tool's card. There is no wall yet, so only the size rules can refuse it,
 * with the loosest top limit: the active level's wall height. Placing on a wall checks precisely.
 */
export function editPlacingSpec(spec: OpeningSpec): void {
  const problem = sizeProblem(spec, currentLevel().height)
  if (problem) return useUI.getState().toast(problem)
  useUI.getState().setOpeningSpec(structuredClone(spec))
}
