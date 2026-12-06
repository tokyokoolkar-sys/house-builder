// An upper level's floor as a solid: its material on top, and an edge and underside in a wall finish (chalk unless told).
import type { ThreeElements } from '@react-three/fiber'
import { useMemo } from 'react'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorFinish, Vec2, WallFinish } from '../../core/types'
import { uprightFaceUVs } from '../finishes/uv'
import { useSlabGeometry } from './floorGeometry'
import { floorMaterial, slabEdgeFor } from './materials'

type SlabMeshProps = Omit<ThreeElements['mesh'], 'geometry' | 'material'> & {
  outline: readonly Vec2[]
  holes: readonly Vec2[][]
  material: FloorFinish
  /** the edge and underside; the chalk of an unpainted wall when left out */
  edge?: WallFinish
  /** how far above the level's floor the top stands */
  top?: number
}

const CHALK = DEFAULT_FINISH.wall()

/** Measured from its level's floor, so it goes in a group at the level's base. */
export function SlabMesh({ outline, holes, material, edge = CHALK, top, ...mesh }: SlabMeshProps) {
  const geometry = useSlabGeometry(outline, holes, top)
  // The slab's own coordinates put the edge's upright faces on x and z alone, which would streak its pattern.
  const laid = useMemo(() => uprightFaceUVs(geometry, 1), [geometry])
  return (
    <mesh {...mesh} geometry={laid} material={[floorMaterial(material), slabEdgeFor(edge)]} castShadow receiveShadow />
  )
}
