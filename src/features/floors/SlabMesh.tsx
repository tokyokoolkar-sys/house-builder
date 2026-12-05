// An upper level's floor as a solid: its material on top, chalk edge and ceiling.
import type { ThreeElements } from '@react-three/fiber'
import type { FloorMaterial, Vec2 } from '../../core/types'
import { useSlabGeometry } from './floorGeometry'
import { floorMaterial, slabEdgeMaterial } from './materials'

type SlabMeshProps = Omit<ThreeElements['mesh'], 'geometry' | 'material'> & {
  outline: readonly Vec2[]
  holes: readonly Vec2[][]
  material: FloorMaterial
  /** how far above the level's floor the top stands */
  top?: number
}

/** Measured from its level's floor, so it goes in a group at the level's base. */
export function SlabMesh({ outline, holes, material, top, ...mesh }: SlabMeshProps) {
  const geometry = useSlabGeometry(outline, holes, top)
  return (
    <mesh {...mesh} geometry={geometry} material={[floorMaterial(material), slabEdgeMaterial]} castShadow receiveShadow />
  )
}
