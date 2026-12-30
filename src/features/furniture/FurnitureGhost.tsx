// v18: the piece the furniture tool would place, drawn as itself where the click would put it (SPEC v18 rule 7, v57 rule 8):
// through the snaps, standing on the floor under its centre. Hidden while the pointer is off the floor. It is the
// geometry of a piece not yet in the house (furnitureGeometry), so it shows each kind's real massing.
import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import type { Mesh } from 'three'
import { useLevelPlace } from '../../core/levels'
import type { Furniture, Vec2 } from '../../core/types'
import { useView } from '../../core/view'
import { trimLook } from '../../scene/group/heldLook'
import { PLANT_MATERIAL } from '../plants/plantGeometry'
import { furnitureGeometry } from './furnitureGeometry'
import { defaultFurnitureFinish, isPlantKind } from './furnitureKinds'
import { useFurnitureGhost } from './furnitureGhostStore'
import { drawnHeight, furnitureLift, furnitureYaw } from './furniturePose'

const noRaycast = () => null

function GhostMesh({ ghost, pointer }: { ghost: Furniture; pointer: RefObject<Vec2 | null> }) {
  const mesh = useRef<Mesh>(null)
  const place = useLevelPlace(ghost.levelId)
  const lift = useView((view) => furnitureLift(view, ghost))
  const bodyHeight = useView((view) => drawnHeight(view, ghost))
  // The ground pointer forgets the point when the pointer leaves the lot; the ghost goes with it.
  useFrame(() => {
    if (mesh.current) mesh.current.visible = pointer.current !== null
  })
  return (
    <mesh
      ref={mesh}
      position={[ghost.at.x, place.base + lift, ghost.at.z]}
      rotation={[0, furnitureYaw(ghost), 0]}
      geometry={furnitureGeometry({ ...ghost, height: bodyHeight })}
      material={isPlantKind(ghost.kind) ? PLANT_MATERIAL : trimLook(ghost.finish ?? defaultFurnitureFinish(ghost.kind), false)}
      raycast={noRaycast}
      renderOrder={1}
    />
  )
}

export function FurnitureGhost({ pointer }: { pointer: RefObject<Vec2 | null> }) {
  const ghost = useFurnitureGhost((s) => s.ghost)
  return ghost ? <GhostMesh ghost={ghost} pointer={pointer} /> : null
}
