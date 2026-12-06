// The one-commit changes a selected floor's card makes. Each is a no-op when the value is already set.
import { useHouse } from '../../core/store'
import { NATURAL, withKind } from '../../core/finishes'
import type { ColorRef, FloorFinishKind, FloorShape, Id } from '../../core/types'

/** Commits one field of a floor, unless the floor is gone or the value is already set. */
function change<K extends keyof FloorShape>(label: string, id: Id, key: K, value: FloorShape[K]): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.floors[id]
  if (!current || JSON.stringify(current[key]) === JSON.stringify(value)) return
  commit(label, (draft) => {
    draft.floors[id][key] = value
  })
}

export function editFloorMaterial(id: Id, kind: FloorFinishKind): void {
  const floor = useHouse.getState().doc.floors[id]
  if (floor) change('Floor material', id, 'finish', withKind(floor.finish, kind, NATURAL.floor))
}

export const editFloorHeight = (id: Id, height: number) => change('Floor height', id, 'height', height)

export function editFloorSides(id: Id, color: ColorRef): void {
  const floor = useHouse.getState().doc.floors[id]
  if (floor) change('Floor sides', id, 'sideFinish', { ...floor.sideFinish, color })
}
