// The solid of one wall: v1's boxes where they will do, else prisms.
import { useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, Mesh, type Material } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import type { Opening, Wall, WallColor } from '../../core/types'
import { arcOf } from './arc'
import { prismTriangles, wallPrisms } from './footprint'
import type { WallEnd } from './joins'
import { wallRotationY } from './wallMath'
import { boxesFor, faceColors } from './wallShape'

export interface WallBodyProps {
  wall: Wall
  openings: readonly Opening[]
  cutHeight: number
  ends: readonly [WallEnd, WallEnd]
  /** the material for each paint colour the wall shows */
  materialFor: (color: WallColor) => Material
  shadows?: boolean
  /** replaced for a wall no ray may hit */
  raycast?: Mesh['raycast']
}

// Always passed to the meshes, never left undefined, so that an inert wall can become pickable again.
const meshRaycast = Mesh.prototype.raycast

function Prisms({ wall, openings, cutHeight, ends, materialFor, shadows, raycast = meshRaycast }: WallBodyProps) {
  const geometry = useMemo(() => {
    const groups = prismTriangles(wallPrisms(wall, openings, cutHeight, ends))
    const built = new BufferGeometry()
    built.setAttribute('position', new Float32BufferAttribute(groups.flat(), 3))
    let start = 0
    groups.forEach((group, i) => {
      built.addGroup(start, group.length / 3, i)
      start += group.length / 3
    })
    built.computeVertexNormals()
    return built
  }, [wall, openings, cutHeight, ends])
  useEffect(() => () => geometry.dispose(), [geometry])

  // In the order of PRISM_FACES.
  const materials = (['chalk', wall.paint.left, wall.paint.right] as const).map(materialFor)
  return (
    <mesh geometry={geometry} material={materials} castShadow={shadows} receiveShadow={shadows} raycast={raycast} />
  )
}

export function WallBody(props: WallBodyProps) {
  const { wall, openings, cutHeight, ends, materialFor, shadows, raycast = meshRaycast } = props
  const [atA, atB] = ends
  if (arcOf(wall) || typeof atA !== 'number' || typeof atB !== 'number') return <Prisms {...props} />

  const materials = faceColors(wall.paint).map(materialFor)
  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={wallRotationY(wall)}>
      {boxesFor(wall, openings, cutHeight, [atA, atB]).map(({ from, to, bottom, top }, i) => (
        <mesh
          key={i}
          position={[(from + to) / 2, (bottom + top) / 2, 0]}
          material={materials}
          castShadow={shadows}
          receiveShadow={shadows}
          raycast={raycast}
        >
          <boxGeometry args={[to - from, top - bottom, WALL_THICKNESS]} />
        </mesh>
      ))}
    </group>
  )
}
