// The solid of one wall: v1's boxes where they will do, else prisms.
import { useEffect, useMemo } from 'react'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Mesh, type Material } from 'three'
import { WALL_THICKNESS } from '../../core/constants'
import type { Opening, Side, Wall, WallFinish } from '../../core/types'
import { arcOf } from './arc'
import { prismSurfaces, wallPrisms } from './footprint'
import type { Band, WallEnd } from './joins'
import { wallRotationY } from './wallMath'
import { boxesFor, faceFinishes, finishesAt, type WallBox } from './wallShape'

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

// Always passed to the meshes, never left undefined, so that an inert wall can become pickable again.
const meshRaycast = Mesh.prototype.raycast

function Prisms({ wall, openings, cutHeight, ends, floor, materialFor, shadows, raycast = meshRaycast }: WallBodyProps) {
  const { geometry, finishes } = useMemo(() => {
    const surfaces = prismSurfaces(wallPrisms(wall, openings, cutHeight, ends, floor), wall)
    const built = new BufferGeometry()
    built.setAttribute('position', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.positions), 3))
    built.setAttribute('uv', new Float32BufferAttribute(surfaces.flatMap((surface) => surface.uvs), 2))
    let start = 0
    surfaces.forEach((surface, i) => {
      built.addGroup(start, surface.positions.length / 3, i)
      start += surface.positions.length / 3
    })
    built.computeVertexNormals()
    return { geometry: built, finishes: surfaces.map((surface) => surface.finish) }
  }, [wall, openings, cutHeight, ends, floor])
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh
      geometry={geometry}
      material={finishes.map(materialFor)}
      castShadow={shadows}
      receiveShadow={shadows}
      raycast={raycast}
    />
  )
}

/** A box of the wall with its texture laid in metres: along the wall from its a end, and up from its floor. */
function boxGeometry({ from, to, bottom, top }: WallBox): BoxGeometry {
  const geometry = new BoxGeometry(to - from, top - bottom, WALL_THICKNESS)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    // Only the two faces of the wall wear a pattern; the ends and top are chalk.
    if (Math.abs(normal.getZ(i)) < 0.5) continue
    uv.setXY(i, (from + to) / 2 + position.getX(i), (bottom + top) / 2 + position.getY(i))
  }
  return geometry
}

function WallBoxMesh({ box, finish, material, shadows, raycast }: { box: WallBox; finish: Record<Side, WallFinish>; material: (finish: WallFinish) => Material; shadows?: boolean; raycast: Mesh['raycast'] }) {
  const { from, to, bottom, top } = box
  const geometry = useMemo(() => boxGeometry({ from, to, bottom, top }), [from, to, bottom, top])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh
      position={[(from + to) / 2, (bottom + top) / 2, 0]}
      geometry={geometry}
      material={faceFinishes(finish).map(material)}
      castShadow={shadows}
      receiveShadow={shadows}
      raycast={raycast}
    />
  )
}

export function WallBody(props: WallBodyProps) {
  const { wall, openings, cutHeight, ends, floor, materialFor, shadows, raycast = meshRaycast } = props
  const [atA, atB] = ends
  if (arcOf(wall) || typeof atA !== 'number' || typeof atB !== 'number') return <Prisms {...props} />

  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={wallRotationY(wall)}>
      {boxesFor(wall, openings, cutHeight, [atA, atB], floor).map((box, i) => (
        <WallBoxMesh
          key={i}
          box={box}
          finish={finishesAt(wall, box.top)}
          material={materialFor}
          shadows={shadows}
          raycast={raycast}
        />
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
