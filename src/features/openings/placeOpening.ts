// The two things the placement tool does with a pointer on a wall: show the ghost there, or place an opening.
// Walls and the openings themselves both call these, so the rule lives in one place.
import { useHouse } from '../../core/store'
import type { GlassUnit, Id, OpeningSpec, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { wallLength } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { FILL_LABELS, snapOffset, specProblem } from './placement'
import { fitToWall } from './spec'
import { DEFAULT_FINISH } from '../../core/finishes'
import { heldUnitFor, useHeldGlass } from './heldGlass'
import { useLastUnit } from './lastUnit'
import { isThin } from '../glass/glassUnit'

/**
 * v34 (SPEC v34 rule 9): the glass unit the tool gives the next opening of this fill: a held unit while it is held for
 * that fill (a pasted window's for glass, a pasted door's own for its door), else the last one picked in the page.
 */
export function unitToPlace(fill: OpeningSpec['fill']): GlassUnit {
  return heldUnitFor(fill) ?? useLastUnit.getState().unit
}

/** Shows the ghost at the snapped spot under along (metres from the wall's a end). */
export function hoverOpeningAt(wallId: Id, along: number): void {
  const wall = useHouse.getState().doc.walls[wallId]
  if (!wall) return useOpeningGhost.getState().hide()
  useOpeningGhost.getState().show({
    wallId,
    offset: snapOffset(along, wallLength(wall)),
    movingId: null,
  })
}

/** Places the chosen spec at the snapped spot, if valid. One commit. */
export function placeOpeningAt(wallId: Id, along: number): void {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return
  const { openingSpec: chosen, openingPreset, openingFlip, openingDepth } = useUI.getState()
  // A glass wall rises to this wall's top.
  const openingSpec = fitToWall(doc, wall, openingPreset, chosen)
  const offset = snapOffset(along, wallLength(wall))
  // A pasted window's glass comes with it (SPEC v21 rule U2b); any other window starts at the default.
  const held = useHeldGlass.getState().glass
  // v25: and its glazing, on glass only (SPEC V9).
  const heldGlazing = useHeldGlass.getState().glazing
  // v34: every opening takes the last glass unit picked, whatever its fill; a unit held for its fill wins while held
  // (SPEC v34 rule 9). Thin is the absent field.
  const unit = unitToPlace(openingSpec.fill)
  // Invalid spots show red as the ghost, and a click there does nothing.
  if (specProblem(doc, wallId, openingSpec, offset)) return
  const id = crypto.randomUUID()
  commit(`Place ${FILL_LABELS[openingSpec.fill].toLowerCase()}`, (draft) => {
    draft.openings[id] = {
      id,
      wallId,
      offset,
      flip: openingFlip,
      ...(openingDepth && { depth: openingDepth }),
      ...structuredClone(openingSpec),
      ...(held && openingSpec.fill === 'glass' ? { glass: structuredClone(held) } : {}),
      ...(heldGlazing && openingSpec.fill === 'glass' ? { glazing: heldGlazing } : {}),
      ...(isThin(unit) ? {} : { unit: structuredClone(unit) }),
      frame: DEFAULT_FINISH.frame(openingSpec.style),
      leaf: DEFAULT_FINISH.leaf(),
    }
  })
}

/**
 * Whether an opening takes pointer events under this tool. Under the tools that
 * act on openings it stops them; under the others the wall or ground behind
 * must still get the click and move.
 */
export function openingBlocksPointer(tool: ToolId): boolean {
  return tool === 'select' || tool === 'opening' || tool === 'paint'
}

/**
 * What an opening does with a click, by tool. Openings only act on a click
 * under select and opening; openingBlocksPointer decides whether they also stop it.
 */
export function openingClickAction(tool: ToolId): 'select' | 'place' | 'none' {
  if (tool === 'select') return 'select'
  return tool === 'opening' ? 'place' : 'none'
}

/** What an opening does with a pointer move, by tool: only the placement tool shows a ghost. */
export function openingMoveAction(tool: ToolId): 'hover' | 'none' {
  return tool === 'opening' ? 'hover' : 'none'
}
