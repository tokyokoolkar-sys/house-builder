import { useEffect, useMemo, useState } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { AUTO_FLOOR_Y, SLAB_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { slabHoles, slabTriangles, stairHoles } from './slab'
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

/** Groups: [0] the top, [1] the edge and underside. */
function slabGeometry(outline: readonly Vec2[], holes: readonly Vec2[][], top: number): BufferGeometry {
  const { positions, uvs, groups } = slabTriangles(outline, holes, -SLAB_THICKNESS, top)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  groups.forEach(({ start, count }, materialIndex) => geometry.addGroup(start, count, materialIndex))
  geometry.computeVertexNormals()
  return geometry
}

/**
 * A slab measured from its level's floor: it hangs SLAB_THICKNESS below and its top stands at `top`,
 * the same hair above the floor as on the ground (AUTO_FLOOR_Y and up). Its underside rests on the wall
 * tops of the level below (v6: levelBase is their top plus the slab). Rebuilt when the outline's or a hole's coordinates change.
 */
export function useSlabGeometry(outline: readonly Vec2[], holes: readonly Vec2[][], top = AUTO_FLOOR_Y): BufferGeometry {
  const key = JSON.stringify([outline, holes])
  const geometry = useMemo(() => {
    const [ring, cut] = JSON.parse(key) as [Vec2[], Vec2[][]]
    return slabGeometry(ring, cut, top)
  }, [key, top])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/** The stair holes in this level's slabs, re-rendering the caller only when one of them changes. */
export function useStairHoles(levelId: Id): Vec2[][] {
  const key = useHouse((s) => JSON.stringify(stairHoles(s.doc, levelId)))
  return useMemo(() => JSON.parse(key) as Vec2[][], [key])
}

/** The same for everything cut out of this level's room slabs: stair holes and voids. */
export function useSlabHoles(levelId: Id): Vec2[][] {
  const key = useHouse((s) => JSON.stringify(slabHoles(s.doc, levelId)))
  return useMemo(() => JSON.parse(key) as Vec2[][], [key])
}
