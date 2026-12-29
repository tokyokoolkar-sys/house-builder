// The Glass switch and the glass of holes through a roof (SPEC v50 rule 15), of one or of several (SPEC v57 rule 25): one step to undo.
import { editEach, patched, type Given, type Ids } from '../../../core/editEach'
import type { FreeShape, Glass, GlassUnit } from '../../../core/types'
import { glassOfItem, sameGlass } from '../../glass/glassModel'
import { sameUnit } from '../../glass/glassUnit'
import { isGlazed, isRoofHole, skylightUnit } from './skylight'

const editHoles = (label: string, ids: Ids, edit: (hole: FreeShape) => FreeShape): void =>
  void editEach(label, 'shape', ids, (shape) => (isRoofHole(shape) ? edit(shape) : shape))

export const setGlazed = (ids: Ids, on: boolean): void =>
  editHoles('Roof glass', ids, (hole) => (isGlazed(hole) === on ? hole : patched(hole, { open: on ? undefined : true })))

export const setSkylightGlass = (ids: Ids, glass: Given<Glass>): void =>
  editHoles('Glass', ids, (hole) => {
    const now = glassOfItem(hole)
    const next = typeof glass === 'function' ? glass(now) : glass
    return sameGlass(now, next) ? hole : { ...hole, glass: { ...next } }
  })

export const setSkylightUnit = (ids: Ids, unit: GlassUnit): void =>
  editHoles('Glass thickness', ids, (hole) => (sameUnit(skylightUnit(hole), unit) ? hole : { ...hole, unit: { ...unit } }))
