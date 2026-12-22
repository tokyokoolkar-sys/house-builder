// The Glass switch and the glass of a hole through a roof, from its card (SPEC v50 rule 15): one commit for one change.
import { useHouse } from '../../../core/store'
import type { FreeShape, Glass, GlassUnit, Id } from '../../../core/types'
import { glassOfItem, sameGlass } from '../../glass/glassModel'
import { sameUnit } from '../../glass/glassUnit'
import { isGlazed, isRoofHole, skylightUnit } from './skylight'

const roofHole = (id: Id): FreeShape | null => {
  const { shapes } = useHouse.getState().doc
  return Object.hasOwn(shapes, id) && isRoofHole(shapes[id]) ? shapes[id] : null
}

export function setGlazed(id: Id, on: boolean): void {
  const shape = roofHole(id)
  if (!shape || isGlazed(shape) === on) return
  useHouse.getState().commit('Roof glass', (draft) => {
    if (on) delete draft.shapes[id].open
    else draft.shapes[id].open = true
  })
}

export function setSkylightGlass(id: Id, glass: Glass): void {
  const shape = roofHole(id)
  if (!shape || sameGlass(glassOfItem(shape), glass)) return
  useHouse.getState().commit('Glass', (draft) => void (draft.shapes[id].glass = { ...glass }))
}

export function setSkylightUnit(id: Id, unit: GlassUnit): void {
  const shape = roofHole(id)
  if (!shape || sameUnit(skylightUnit(shape), unit)) return
  useHouse.getState().commit('Glass thickness', (draft) => void (draft.shapes[id].unit = { ...unit }))
}
