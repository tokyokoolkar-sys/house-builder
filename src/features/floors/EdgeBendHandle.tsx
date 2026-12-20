// The sphere at the middle of a floor's edge (v19), and v39 a void's: drag it to bend the edge (useEdgeBend).
import { useEffect, useId, useState } from 'react'
import { Mesh, Vector3, type Intersection, type Raycaster } from 'three'
import { hoverBend } from '../../scene/placing/bendHover'
import type { Vec2 } from '../../core/types'
import { handleColor } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import type { BendHandlers } from './useEdgeBend'

/** the bend handle at an edge's middle: a sphere, as a roof edge's is */
export const BEND_RADIUS = 0.11

const handleCentre = new Vector3()

/**
 * v46: handles are drawn over everything, so they are picked before everything (as a roof's, a wall's and an
 * opening's are), and before the + along the edge; among themselves, the one whose centre the pointer is closest to.
 */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(handleCentre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

/** The sphere at an edge's middle (v19): drag to bend the edge, double-click to straighten it. */
export function BendHandle({ at, y, held, handlers }: { at: Vec2; y: number; held: boolean; handlers: BendHandlers }) {
  const [hovered, setHovered] = useState(false)
  // v46: the + along the edge stands aside while this is hovered (SPEC v46 rule 15).
  const key = useId()
  useEffect(() => () => hoverBend(key, false), [key])
  return (
    <mesh
      position={[at.x, y, at.z]}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
        hoverBend(key, true)
      }}
      onPointerOut={() => {
        setHovered(false)
        hoverBend(key, false)
      }}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onDoubleClick={handlers.onDoubleClick}
      onClick={handlers.onClick}
    >
      <sphereGeometry args={[BEND_RADIUS, 20, 14]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={BEND_RADIUS} renderOrder={10} />
    </mesh>
  )
}
