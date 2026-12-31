// v57 (SPEC v57 rule 56): a piece of furniture or a plant, in the hand and placed, for its shaders to be made before the first one shows
// (bar/HandsAhead). A plant's colours are in its leaves, and a lamp has a part that is lit.
import { useState } from 'react'
import { emptyDoc } from '../../core/doc'
import { WAITS } from '../../scene/group/heldLook'
import { WornBoth } from '../finishes/FinishesAhead'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { furnitureGeometry } from './furnitureGeometry'
import { pieceToPlace } from './furnitureHand'
import { defaultFurnitureFinish, isFurnitureKind, isLightKind, isPlantKind, newFurniture } from './furnitureKinds'
import { LIGHT_MATERIAL } from './lights'

const plant = newFurniture('shrub', { x: 0, z: 0 }, 'ground', 0, 'ahead')

const PlantAhead = () =>
  [false, true].map((placed) => <mesh key={String(placed)} geometry={furnitureGeometry(plant)} material={PLANT_MATERIAL} receiveShadow={placed} />)

const LampAhead = () => (
  <mesh material={LIGHT_MATERIAL} receiveShadow>
    <boxGeometry />
  </mesh>
)

const FLAT = new Float32Array(6)
/** Round what stands in another's way (ZonesLayer); the room it needs is one of the marks (scene/MarksAhead). */
const ClashAhead = () => (
  <lineSegments>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[FLAT, 3]} />
    </bufferGeometry>
    <lineBasicMaterial />
  </lineSegments>
)

/** This piece in the finish the next one of it gets. */
export function PieceAhead({ look }: { look: string | null }) {
  const [doc] = useState(emptyDoc)
  if (look === null || !isFurnitureKind(look)) return null
  const { finish = defaultFurnitureFinish(look) } = pieceToPlace(doc, look, { x: 0, z: 0 }, doc.levels[0].id, 0, 'ahead')
  return (
    <>
      {isPlantKind(look) ? <PlantAhead /> : <WornBoth family="trim" finish={finish} waits={WAITS} />}
      {isLightKind(look) ? <LampAhead /> : null}
      <ClashAhead />
    </>
  )
}

/** What of all of them no finish is drawn with (finishes/FinishesAhead). */
export function FurnitureAhead() {
  return (
    <>
      <PlantAhead />
      <LampAhead />
      <ClashAhead />
    </>
  )
}
