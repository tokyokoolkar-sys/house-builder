// The rooms feature's one layer: the selected room's outline and, v22, in Plan, the names, areas and dimensions.
import { DimensionsLayer } from './DimensionsLayer'
import { RoomLabelsLayer } from './RoomLabelsLayer'
import { RoomsLayer } from './RoomsLayer'

export function RoomsLayers() {
  return (
    <>
      <RoomsLayer />
      <RoomLabelsLayer />
      <DimensionsLayer />
    </>
  )
}
