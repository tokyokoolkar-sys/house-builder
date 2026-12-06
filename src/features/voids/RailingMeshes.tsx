// The railing along a void's open edges: steel posts and top rail, glass between. Measured from
// the void's level floor, so it goes in a group at the level's base.
import { memo, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three'
import { RAILING_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Vec2, Void } from '../../core/types'
import {
  GLASS_BOTTOM,
  GLASS_THICKNESS,
  GLASS_TOP,
  POST_SIZE,
  RAIL_HEIGHT,
  RAIL_WIDTH,
  railingParts,
  voidRuns,
  type Run,
} from './railing'

/** the column's steel (columns/ColumnMeshes) */
const steel = new MeshStandardMaterial({ color: '#6e757d', metalness: 0.1, roughness: 0.45 })
/** the window's glass (openings/OpeningMeshes); it must not hide what lies behind it */
const glass = new MeshStandardMaterial({
  color: '#cfe6ef',
  roughness: 0.85,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
})
/** every part is this box, stretched */
const box = new BoxGeometry(1, 1, 1)
const noRaycast = () => null

/** posts stop under the rail */
const POST_HEIGHT = RAILING_HEIGHT - RAIL_HEIGHT

interface PartProps {
  at: Vec2
  turn: number
  bottom: number
  /** along the run, up, across it */
  size: [number, number, number]
  material: MeshStandardMaterial
  pickable: boolean
}

function Part({ at, turn, bottom, size, material, pickable }: PartProps) {
  return (
    <mesh
      geometry={box}
      material={material}
      position={[at.x, bottom + size[1] / 2, at.z]}
      rotation-y={turn}
      scale={size}
      castShadow={material === steel}
      receiveShadow
      raycast={pickable ? Mesh.prototype.raycast : noRaycast}
    />
  )
}

/** `pickable` is false below the active level, where it is only a picture. */
function RailingView({ shape, pickable }: { shape: Void; pickable: boolean }) {
  // As text, so it re-renders only when the runs move, not on every commit.
  const runs = useHouse((s) => JSON.stringify(voidRuns(s.doc, shape)))
  const { posts, rails, panels } = useMemo(() => railingParts(JSON.parse(runs) as Run[]), [runs])
  return (
    <>
      {posts.map(({ at, turn }, i) => (
        <Part key={`post-${i}`} at={at} turn={turn} bottom={0} size={[POST_SIZE, POST_HEIGHT, POST_SIZE]} material={steel} pickable={pickable} />
      ))}
      {rails.map(({ at, turn, length }, i) => (
        <Part key={`rail-${i}`} at={at} turn={turn} bottom={POST_HEIGHT} size={[length, RAIL_HEIGHT, RAIL_WIDTH]} material={steel} pickable={pickable} />
      ))}
      {panels.map(({ at, turn, length }, i) => (
        <Part key={`glass-${i}`} at={at} turn={turn} bottom={GLASS_BOTTOM} size={[length, GLASS_TOP - GLASS_BOTTOM, GLASS_THICKNESS]} material={glass} pickable={pickable} />
      ))}
    </>
  )
}

export const Railing = memo(RailingView)
