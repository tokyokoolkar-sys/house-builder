// v57: a plant, whose colours are in its leaves, and the lit part of a lamp, in the hand and placed, for their shaders to be made before
// the first one shows (bar/HandsAhead). All other furniture wears a finish (finishes/FinishesAhead).
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { furnitureGeometry } from './furnitureGeometry'
import { newFurniture } from './furnitureKinds'
import { LIGHT_MATERIAL } from './lights'

const plant = newFurniture('shrub', { x: 0, z: 0 }, 'ground', 0, 'ahead')

export function FurnitureAhead() {
  return (
    <>
      {[false, true].map((placed) => (
        <mesh key={String(placed)} geometry={furnitureGeometry(plant)} material={PLANT_MATERIAL} receiveShadow={placed} />
      ))}
      <mesh material={LIGHT_MATERIAL} receiveShadow>
        <boxGeometry />
      </mesh>
    </>
  )
}
