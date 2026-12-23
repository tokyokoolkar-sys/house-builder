// v18: the furniture tool's card: the catalogue by room, one button per kind (SPEC v18 rule 4).
import type { FurnitureKind } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FURNITURE_KIND_IDS, FURNITURE_ROOMS, FURNITURE_KINDS } from './furnitureKinds'
import { pickFurniture, pickPlantShape, useFurnitureTool } from './furnitureToolStore'
import { PlantShapeRow } from './PlantShapeRow'
import { firstShape } from './plantShapes'
import './furniture.css'

const byRoom = FURNITURE_ROOMS.map((room) => ({ room, kinds: FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].room === room) }))

export function FurnitureCatalogue() {
  const picked = useFurnitureTool((s) => s.picked)
  const shapes = useFurnitureTool((s) => s.shapes)
  // A second press on the picked kind unpicks it, as Esc does.
  const choose = (kind: FurnitureKind) => pickFurniture(picked === kind ? null : kind)
  return (
    <div className="furniture-catalogue">
      {byRoom.map(({ room, kinds }) => (
        <OptionGroup key={room} label={room}>
          {kinds.map((kind) => (
            <OptionButton key={kind} selected={picked === kind} onClick={() => choose(kind)}>
              {FURNITURE_KINDS[kind].label}
            </OptionButton>
          ))}
        </OptionGroup>
      ))}
      {picked ? <PlantShapeRow kind={picked} shape={shapes[picked] ?? firstShape(picked)} onPick={(shape) => pickPlantShape(picked, shape)} /> : null}
      <p className="furniture-hint">{picked ? 'Click the floor to place it. Esc puts it down.' : 'Pick a piece, then click the floor to place it.'}</p>
    </div>
  )
}
