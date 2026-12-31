// The two things the placement tool does with a pointer on a wall: show the ghost there, or place an opening.
// Walls and the openings themselves both call these, so the rule lives in one place.
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc, Id, Opening, OpeningSpec, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { isHidden, isLocked } from '../../core/lockFlags'
import { distance } from '../../core/geometry'
import { sayCapOnce } from '../catalog/capSaid'
import { finishesThatFit } from '../catalog/catalogRules'
import { wallLength, wallPointAt } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { askedOpening, labelOf, snapOffset, specProblem } from './placement'
import { fitToWall } from './spec'
import { finishesToPlace } from './openingSettings'
import { heldUnitFor, useHeldGlass } from './heldGlass'
import { useLastUnit } from './lastUnit'
import { isThin } from '../glass/glassUnit'
import { cornerSnapped } from './cornerSnap'
import { anchored } from './runs'

/** a hand is never quite still, metres */
const NEAR = 0.05

/**
 * v34 (SPEC v34 rule 9): the glass unit the tool gives the next opening of this fill: a held unit while it is held for
 * that fill (a pasted window's for glass, a pasted door's own for its door), else the last one picked in the page.
 */
export function unitToPlace(fill: OpeningSpec['fill']): GlassUnit {
  return heldUnitFor(fill) ?? useLastUnit.getState().unit
}

/** The opening tool's choice: what it places, which way, and where across the wall. */
export type PlacingChoice = Pick<ReturnType<typeof useUI.getState>, 'openingSpec' | 'openingPreset' | 'openingFlip' | 'openingDepth'>

/** v44 (SPEC v44 E1): whether a wall takes the opening tool: any drawn wall that is not hidden or locked. */
export const takesOpenings = (doc: HouseDoc, wallId: Id): boolean =>
  Object.hasOwn(doc.walls, wallId) && !isHidden(doc, 'wall', doc.walls[wallId]) && !isLocked(doc, 'wall', doc.walls[wallId])

/**
 * The opening the tool would place with its centre `offset` along the wall (already snapped): the chosen spec (a glass
 * wall risen to this wall's top), flip and depth side, an end in reach of a corner snapped onto it (SPEC v44 E3), and
 * on the wall under its centre. Its glass and how that opens are those the tool holds, for they too say what it is and where it may
 * stand (SPEC v57 rule 50). Its id is empty. The ghost draws it and a click places it. Null without the wall.
 */
export function openingToPlace(doc: HouseDoc, wallId: Id, offset: number, choice: PlacingChoice = useUI.getState()): Opening | null {
  const wall = doc.walls[wallId]
  if (!wall) return null
  const { openingSpec: chosen, openingPreset, openingFlip, openingDepth } = choice
  const spec = fitToWall(doc, wall, openingPreset, chosen)
  const asked: Opening = { ...askedOpening(doc, wallId, structuredClone(spec), offset), flip: openingFlip }
  if (openingDepth) asked.depth = openingDepth
  // A pasted window's glass comes with it (SPEC v21 rule U2b), and any other has the glass its part used last (SPEC v57 rule 9); v25: and
  // its glazing, on glass only (SPEC V9).
  const { glass, glazing } = useHeldGlass.getState()
  if (glass && asked.fill === 'glass') asked.glass = structuredClone(glass)
  if (glazing && asked.fill === 'glass') asked.glazing = glazing
  return anchored(doc, cornerSnapped(doc, asked))
}

/** How far a spot on a wall is from an opening's middle, along the walls of one storey. */
function awayFrom(doc: HouseDoc, { wallId: standsOn, offset }: Pick<Opening, 'wallId' | 'offset'>, wallId: Id, along: number): number {
  const [own, under] = [doc.walls[standsOn], doc.walls[wallId]]
  return own && under && own.levelId === under.levelId ? distance(wallPointAt(own, offset), wallPointAt(under, along)) : Infinity
}

/**
 * v57: whether the pointer is still at the one just placed, where the next never fits: a red one there at once reads as a refusal of what
 * was done. At any height on the wall, for the height of a click says nothing of where an opening goes.
 */
function stillAtPlaced(doc: HouseDoc, wallId: Id, along: number): boolean {
  const { placed } = useOpeningGhost.getState()
  return placed !== null && Object.hasOwn(doc.openings, placed.id) && awayFrom(doc, doc.openings[placed.id], wallId, along) <= placed.reach
}

/** Shows the ghost at the snapped spot under along (metres from the wall's a end). */
export function hoverOpeningAt(wallId: Id, along: number): void {
  const { doc } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall || !takesOpenings(doc, wallId)) return useOpeningGhost.getState().hide()
  if (stillAtPlaced(doc, wallId, along)) return useOpeningGhost.getState().stay()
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
  if (!wall || !takesOpenings(doc, wallId)) return
  // A glass wall rises to this wall's top; an end near a corner snaps onto it (SPEC v44 E3).
  const placed = openingToPlace(doc, wallId, snapOffset(along, wallLength(wall)))
  if (!placed) return
  const openingSpec = placed
  // v34: every opening takes the last glass unit picked, whatever its fill; a unit held for its fill wins while held
  // (SPEC v34 rule 9). Thin is the absent field.
  const unit = unitToPlace(openingSpec.fill)
  // The ghost there is red, with the reason; v57: a click says it too. At the one just placed there is no ghost, and nothing is refused.
  const problem = specProblem(doc, placed.wallId, placed, placed.offset)
  if (problem) return stillAtPlaced(doc, wallId, along) ? undefined : useUI.getState().toast(problem)
  const id = crypto.randomUUID()
  const wanted = finishesToPlace(openingSpec)
  const finishes = finishesThatFit(doc, wanted)
  const { width, height, sill, fill, style, panes, shape, rise, glass, glazing } = placed
  commit(`Place ${labelOf(doc, placed).toLowerCase()}`, (draft) => {
    draft.openings[id] = {
      id,
      wallId: placed.wallId,
      offset: placed.offset,
      flip: placed.flip,
      ...(placed.depth && { depth: placed.depth }),
      ...structuredClone({ width, height, sill, fill, style, panes }),
      ...(shape !== undefined && { shape }),
      ...(rise !== undefined && { rise }),
      ...(glass && { glass: structuredClone(glass) }),
      ...(glazing && { glazing }),
      ...(isThin(unit) ? {} : { unit: structuredClone(unit) }),
      ...finishes,
    }
  })
  if (finishes.frame !== wanted.frame || finishes.leaf !== wanted.leaf) sayCapOnce()
  // A corner may have drawn it away from under the pointer: then as far as that.
  useOpeningGhost.getState().rest({ id, reach: Math.max(width / 2, awayFrom(doc, placed, wallId, along) + NEAR) })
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
