import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import type { Vec2 } from '../../core/types'
import { floorTriangles } from './triangulate'

export function floorGeometry(nodes: readonly Vec2[], y: number): BufferGeometry {
  const { positions, uvs, indices } = floorTriangles(nodes, y)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.computeVertexNormals()
  return geometry
}

/** Rebuilt when the outline changes; the GPU copy is released when it does. */
export function useFloorGeometry(nodes: readonly Vec2[], y: number): BufferGeometry {
  const geometry = useMemo(() => floorGeometry(nodes, y), [nodes, y])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}
