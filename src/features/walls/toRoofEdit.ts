// The card's "Up to roof" switch (SPEC v15 rule 17): one commit, refused on a curved wall.
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcOf } from './arc'
import { CURVED_TO_ROOF_MESSAGE } from './toRoof'

/** Turns "Up to roof" on or off for a wall, as one commit; a curved wall is refused (rule 17). */
export function setToRoof(id: Id, on: boolean): void {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[id]
  if (!wall || Boolean(wall.toRoof) === on) return
  if (on && arcOf(wall)) return useUI.getState().toast(CURVED_TO_ROOF_MESSAGE)
  commit(on ? 'Wall up to roof' : 'Wall to its own height', (draft) => {
    if (on) draft.walls[id].toRoof = true
    else delete draft.walls[id].toRoof
  })
}
