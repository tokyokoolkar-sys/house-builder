import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useState } from 'react'
import { COLOR_POP, WALL_COLOR_HEX } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id, Side } from '../../core/types'
import { useUI } from '../../core/ui'
import { useWallCutHeight, useWallPointer, type WallHit } from '../walls'
import { paintPatch, PATCH_DEPTH } from './patch'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4

interface Hover {
  wallId: Id
  side: Side
}

// Keeps the previous object when the side is unchanged, so moving within one
// face does not re-render the overlay on every pointer move.
function nextHover(prev: Hover | null, hit: WallHit | null): Hover | null {
  if (!hit) return null
  if (prev && prev.wallId === hit.wallId && prev.side === hit.side) return prev
  return { wallId: hit.wallId, side: hit.side }
}

function paintSide(hit: WallHit, event: ThreeEvent<MouseEvent>): void {
  if (event.delta > CLICK_SLOP_PX) return
  const color = useUI.getState().paintColor
  const { commit, doc } = useHouse.getState()
  const wall = doc.walls[hit.wallId]
  // Painting a side that already has the colour would add an undo step that changes nothing.
  if (!wall || wall.paint[hit.side] === color) return
  commit('Paint wall', (draft) => {
    draft.walls[hit.wallId].paint[hit.side] = color
  })
}

// Keeps the overlay out of the pointer's way: it is only a picture of the paint to come.
const noRaycast = () => null

function PaintOverlay({ wallId, side }: Hover) {
  const wall = useHouse((s) => s.doc.walls[wallId])
  const color = useUI((s) => s.paintColor)
  const cutHeight = useWallCutHeight(wallId)
  if (!wall) return null
  const { position, rotationY, width, height } = paintPatch(wall, side, cutHeight)
  return (
    <mesh position={position} rotation-y={rotationY} raycast={noRaycast}>
      <boxGeometry args={[width, height, PATCH_DEPTH]} />
      {/* toneMapped off, so the swatch shows the exact hex rather than a tone-mapped shade */}
      <meshBasicMaterial
        color={WALL_COLOR_HEX[color]}
        transparent
        opacity={0.7}
        depthWrite={false}
        toneMapped={false}
      />
      <Edges color={COLOR_POP} linewidth={1.5} />
    </mesh>
  )
}

function PaintController() {
  const [hover, setHover] = useState<Hover | null>(null)
  useWallPointer(true, {
    onMove: (hit) => setHover((prev) => nextHover(prev, hit)),
    onClick: paintSide,
  })
  return hover ? <PaintOverlay {...hover} /> : null
}

/** Mounted always; the controller (and its pointer subscription) only while the paint tool is active. */
export function PaintLayer() {
  const active = useUI((s) => s.tool === 'paint')
  return active ? <PaintController /> : null
}
