import { useEffect, useMemo, useState } from 'react'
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

/** The outline's content, so two arrays with the same coordinates share one key. */
export function floorKey(nodes: readonly Vec2[]): string {
  return nodes.map((node) => `${node.x},${node.z}`).join(';')
}

/** Rebuilt when the outline's coordinates change, not when its array is new; the GPU copy is released when it does. */
export function useFloorGeometry(nodes: readonly Vec2[], y: number): BufferGeometry {
  const key = floorKey(nodes)
  // The first array seen for this content; a new array with the same coordinates keeps it, so the memo below sees no change.
  const [outline, setOutline] = useState(nodes)
  if (floorKey(outline) !== key) setOutline(nodes)
  const geometry = useMemo(() => floorGeometry(outline, y), [outline, y])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}
