// v56 (SPEC v56 rules 2 to 5): the paints of single edges and rims in the slabs of a level, which part of the house keeps each, and
// what becomes of them when the storey is painted whole or a level comes or goes.
import type { FreeShape, HouseDoc, Id } from './types'

const indexOf = (doc: Pick<HouseDoc, 'levels'>, id: Id) => doc.levels.findIndex((level) => level.id === id)

/** Which of a cut's rims is the one in this level's slab: by how many levels that stands over the cut's own. */
export const rimKey = (doc: Pick<HouseDoc, 'levels'>, shapeLevel: Id, levelId: Id): string => String(indexOf(doc, levelId) - indexOf(doc, shapeLevel))

/** A cut's rims without any, the field gone when none is left. */
function setRims(shape: FreeShape, rims: NonNullable<FreeShape['rims']>): void {
  if (Object.keys(rims).length) shape.rims = rims
  else delete shape.rims
}

/** Whether an edge or a rim in this level's slabs has a paint of its own. */
export function hasOwnSlabPaints(doc: HouseDoc, levelId: Id): boolean {
  const below = doc.levels[indexOf(doc, levelId) - 1]?.id
  return (
    Object.values(doc.rooms).some((room) => room.levelId === levelId && room.edge) ||
    Object.values(doc.floors).some((floor) => floor.levelId === levelId && floor.edge) ||
    Object.values(doc.voids).some((shape) => shape.levelId === levelId && shape.rim) ||
    Object.values(doc.stairs).some((stair) => stair.levelId === below && stair.rim) ||
    // A cut made solid opens no hole; it keeps its rims in case it is made a cut again.
    Object.values(doc.shapes).some((shape) => shape.mode === 'cut' && shape.rims?.[rimKey(doc, shape.levelId, levelId)])
  )
}

/** Takes the paint of every single edge and rim in this level's slabs off a draft: they wear the storey's again. */
export function clearOwnSlabPaints(draft: HouseDoc, levelId: Id): void {
  // A stair's hole is in the slab of the level over it.
  const below = draft.levels[indexOf(draft, levelId) - 1]?.id
  for (const room of Object.values(draft.rooms)) if (room.levelId === levelId) delete room.edge
  for (const floor of Object.values(draft.floors)) if (floor.levelId === levelId) delete floor.edge
  for (const shape of Object.values(draft.voids)) if (shape.levelId === levelId) delete shape.rim
  for (const stair of Object.values(draft.stairs)) if (stair.levelId === below) delete stair.rim
  for (const shape of Object.values(draft.shapes)) {
    if (!shape.rims) continue
    const rims = { ...shape.rims }
    delete rims[rimKey(draft, shape.levelId, levelId)]
    setRims(shape, rims)
  }
}

/**
 * Every cut's rims after the list of levels changed from `before` to the draft's: each stays with the slab it is in, and goes
 * with a slab that went.
 */
export function carryRims(before: Pick<HouseDoc, 'levels'>, draft: HouseDoc): void {
  for (const shape of Object.values(draft.shapes)) {
    if (!shape.rims) continue
    const own = indexOf(before, shape.levelId)
    setRims(
      shape,
      Object.fromEntries(
        Object.entries(shape.rims).flatMap(([key, rim]) => {
          const level = before.levels[own + Number(key)]
          return level && indexOf(draft, level.id) >= 0 ? [[rimKey(draft, shape.levelId, level.id), rim]] : []
        }),
      ),
    )
  }
}
