// The commits that change an opening already on a wall, and the opening tool's own spec.
// The cards and the resize handles go through here, so every refusal says why in the same words.
import { currentLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id, Opening, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { FILL_LABELS, sizeProblem, specProblem } from './placement'
import type { Placed } from './resize'

/** An opening's size and place, without the rest of it. */
export function placedOf({ width, height, sill, fill, style, panes, offset }: Opening): Placed {
  return { spec: { width, height, sill, fill, style, panes }, offset }
}

export function samePlaced(a: Placed, b: Placed): boolean {
  const key = ({ spec: s, offset }: Placed) =>
    [offset, s.width, s.height, s.sill, s.fill, s.style, s.panes.across, s.panes.down].join()
  return key(a) === key(b)
}

/** One commit, or none: nothing changed, or the rules refuse it and a toast says why. */
function change(verb: 'Edit' | 'Resize', id: Id, next: Placed): void {
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || samePlaced(placedOf(opening), next)) return
  const problem = specProblem(doc, opening.wallId, next.spec, next.offset, id)
  if (problem) return useUI.getState().toast(problem)
  commit(`${verb} ${FILL_LABELS[next.spec.fill].toLowerCase()}`, (draft) => {
    Object.assign(draft.openings[id], structuredClone(next.spec), { offset: next.offset })
  })
}

/** A change from the selected opening's card. The centre stays where it is. */
export function editOpening(id: Id, spec: OpeningSpec): void {
  const opening = useHouse.getState().doc.openings[id]
  if (opening) change('Edit', id, { spec, offset: opening.offset })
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
