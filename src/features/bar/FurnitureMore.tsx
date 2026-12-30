// v57 (SPEC v57 rule 19): what More has of plants: another one of the same shape and size, grown anew. Of furniture it has nothing: its sizes
// stand on it and its colour is in the bar.
import { useHouse } from '../../core/store'
import { OptionGroup } from '../../hud/controls'
import { regrowPlant } from '../furniture/furnitureEdit'
import { isPlantKind } from '../furniture/furnitureKinds'
import { everyOf, type Which } from './kinds/record'

export function FurnitureMore(which: Which) {
  const pieces = useHouse((s) => s.doc.furniture)
  const plants = everyOf(which).filter((id) => Object.hasOwn(pieces, id) && isPlantKind(pieces[id].kind))
  if (plants.length === 0) return null
  return (
    <OptionGroup label={plants.length === 1 ? 'As it grew' : 'As they grew'}>
      {/* An action, not a choice: a plain button in the options' look. */}
      <button type="button" className="option-button" onClick={() => regrowPlant(plants)}>
        Grow another
      </button>
    </OptionGroup>
  )
}
