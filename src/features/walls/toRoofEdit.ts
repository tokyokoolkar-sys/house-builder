// "Up to roof" (SPEC v15 rule 17): one commit, refused on a curved wall. v57: for one wall or for several.
import { editEach, patched, type Ids } from '../../core/editEach'
import { arcOf } from './arc'
import { CURVED_TO_ROOF_MESSAGE } from './toRoof'

export const setToRoof = (ids: Ids, on: boolean): void =>
  void editEach(on ? 'Wall up to roof' : 'Wall to its own height', 'wall', ids, (wall) => {
    if (Boolean(wall.toRoof) === on) return wall
    return on && arcOf(wall) ? CURVED_TO_ROOF_MESSAGE : patched(wall, { toRoof: on || undefined })
  })
