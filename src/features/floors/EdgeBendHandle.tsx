// The sphere at the middle of a floor's edge (v19), and v39 a void's: drag it to bend the edge (useEdgeBend).
import { useState } from 'react'
import type { Vec2 } from '../../core/types'
import { handleColor } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import type { BendHandlers } from './useEdgeBend'

/** the bend handle at an edge's middle: a sphere, as a roof edge's is */
export const BEND_RADIUS = 0.11

/** The sphere at an edge's middle (v19): drag to bend the edge, double-click to straighten it. */
export function BendHandle({ at, y, held, handlers }: { at: Vec2; y: number; held: boolean; handlers: BendHandlers }) {
  const [hovered, setHovered] = useState(false)
  return (
    <mesh
      position={[at.x, y, at.z]}
      renderOrder={10}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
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
