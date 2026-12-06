// The one-commit changes a selected floor's card makes. Each is a no-op when the value is already set.
import { useHouse } from '../../core/store'
import type { FloorShape, Id } from '../../core/types'

/** Commits one field of a floor, unless the floor is gone or the value is already set. */
function change<K extends keyof FloorShape>(label: string, id: Id, key: K, value: FloorShape[K]): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.floors[id]
  if (!current || JSON.stringify(current[key]) === JSON.stringify(value)) return
  commit(label, (draft) => {
    draft.floors[id][key] = value
  })
}

export const editFloorHeight = (id: Id, height: number) => change('Floor height', id, 'height', height)

/** Where the arrow stands: the average of the outline's corners. */
export function floorCentre(floor: Pick<FloorShape, 'nodes'>): { x: number; z: number } {
  const n = floor.nodes.length
  return { x: floor.nodes.reduce((sum, p) => sum + p.x, 0) / n, z: floor.nodes.reduce((sum, p) => sum + p.z, 0) / n }
}
