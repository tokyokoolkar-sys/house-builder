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
