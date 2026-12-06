// The one-commit changes a selected floor's card makes. Each is a no-op when the value is already set.
import { useHouse } from '../../core/store'
import type { FloorMaterial, FloorShape, Id, WallColor } from '../../core/types'

/** Commits one field of a floor, unless the floor is gone or the value is already set. */
function change<K extends keyof FloorShape>(label: string, id: Id, key: K, value: FloorShape[K]): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.floors[id]
  if (!current || current[key] === value) return
  commit(label, (draft) => {
    draft.floors[id][key] = value
  })
}

export const editFloorMaterial = (id: Id, material: FloorMaterial) => change('Floor material', id, 'material', material)

export const editFloorHeight = (id: Id, height: number) => change('Floor height', id, 'height', height)

export const editFloorSides = (id: Id, sidePaint: WallColor) => change('Floor sides', id, 'sidePaint', sidePaint)
