// The solid of one wall: v1's boxes where they will do, else prisms.
import { useEffect, useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute, Mesh, type Material } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening, Wall, WallFinish } from '../../core/types'
import { arcOf } from './arc'
import { prismTriangles, wallPrisms } from './footprint'
import type { Band, WallEnd } from './joins'
import { wallRotationY } from './wallMath'
import { boxesFor, faceFinishes } from './wallShape'

export interface WallBodyProps {
  wall: Wall
  openings: readonly Opening[]
  cutHeight: number
  ends: readonly [WallEnd, WallEnd]
  /** where the drawn stretch of height starts, from the wall's floor; left out, the floor */
  floor?: number
  /** the material for each finish the wall shows */
  materialFor: (finish: WallFinish) => Material
  shadows?: boolean
  /** replaced for a wall no ray may hit */
  raycast?: Mesh['raycast']
}

/** a wall's ends and top */
const END_FINISH = DEFAULT_FINISH.wall()

// Always passed to the meshes, never left undefined, so that an inert wall can become pickable again.
const meshRaycast = Mesh.prototype.raycast

function Prisms({ wall, openings, cutHeight, ends, floor, materialFor, shadows, raycast = meshRaycast }: WallBodyProps) {
  const geometry = useMemo(() => {
    const groups = prismTriangles(wallPrisms(wall, openings, cutHeight, ends, floor))
    const built = new BufferGeometry()
    built.setAttribute('position', new Float32BufferAttribute(groups.flat(), 3))
    let start = 0
    groups.forEach((group, i) => {
      built.addGroup(start, group.length / 3, i)
      start += group.length / 3
    })
    built.computeVertexNormals()
    return built
  }, [wall, openings, cutHeight, ends, floor])
  useEffect(() => () => geometry.dispose(), [geometry])

  // In the order of PRISM_FACES.
  const materials = [END_FINISH, wall.finish.left, wall.finish.right].map(materialFor)
  return (
    <mesh geometry={geometry} material={materials} castShadow={shadows} receiveShadow={shadows} raycast={raycast} />
  )
}

export function WallBody(props: WallBodyProps) {
  const { wall, openings, cutHeight, ends, floor, materialFor, shadows, raycast = meshRaycast } = props
  const [atA, atB] = ends
  if (arcOf(wall) || typeof atA !== 'number' || typeof atB !== 'number') return <Prisms {...props} />

  const materials = faceFinishes(wall.finish).map(materialFor)
  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={wallRotationY(wall)}>
      {boxesFor(wall, openings, cutHeight, [atA, atB], floor).map(({ from, to, bottom, top }, i) => (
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

/** The whole wall up to `cutHeight`, one body for each stretch of height whose ends are cut alike. */
export function BandedWallBody({ bands, cutHeight, ...props }: Omit<WallBodyProps, 'ends' | 'floor'> & { bands: readonly Band[] }) {
  return bands
    .filter((band) => band.bottom < cutHeight)
    .map((band) => (
      <WallBody
        key={band.bottom}
        {...props}
        floor={band.bottom}
        cutHeight={Math.min(cutHeight, band.top)}
        ends={band.ends}
      />
    ))
}
