import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { DoubleSide, FrontSide } from 'three'
import { COLOR_POP, GROUND_LEVEL_ID } from '../../core/constants'
import { rememberCustom, resolveColor } from '../../core/finishes'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id, Side } from '../../core/types'
import { useUI } from '../../core/ui'
import { useWallCutHeight, useWallPointer, type WallHit } from '../walls'
import { curvedPatchGeometry, paintPatch, PATCH_DEPTH } from './patch'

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
  const finish = useUI.getState().paintFinish
  const { commit, doc } = useHouse.getState()
  const wall = doc.walls[hit.wallId]
  // Painting a side that already has the finish would add an undo step that changes nothing.
  const current = wall?.finish[hit.side]
  if (!wall || (current.kind === finish.kind && current.color === finish.color)) return
  commit('Paint wall', (draft) => {
    draft.walls[hit.wallId].finish[hit.side] = { ...finish }
    // A custom colour joins the house's recent ones in the same step.
    draft.customColors = rememberCustom(draft.customColors, finish.color)
  })
}

// Keeps the overlay out of the pointer's way: it is only a picture of the paint to come.
const noRaycast = () => null

function PaintOverlay({ wallId, side }: Hover) {
  const wall = useHouse((s) => s.doc.walls[wallId])
  const color = useUI((s) => s.paintFinish.color)
  const cutHeight = useWallCutHeight(wallId)
  const { base, relation } = useLevelPlace(wall?.levelId ?? GROUND_LEVEL_ID)
  // A curved wall gets a strip that follows the arc; a straight one keeps its box.
  const strip = useMemo(
    () => (wall && wall.bulge !== 0 ? curvedPatchGeometry(wall, side, cutHeight) : null),
    [wall, side, cutHeight],
  )
  useEffect(() => () => strip?.dispose(), [strip])
  // The level can change (PageUp) while the pointer rests on a wall of the old one.
  if (!wall || relation !== 'active') return null
  // toneMapped off, so the swatch shows the exact hex rather than a tone-mapped shade
  const material = (
    <meshBasicMaterial
      color={resolveColor(color)}
      transparent
      opacity={0.7}
      depthWrite={false}
      toneMapped={false}
      side={strip ? DoubleSide : FrontSide}
    />
  )
  // Both shapes are measured from the wall's floor, so the group stands them on its level.
  if (strip) {
    return (
      <group position-y={base}>
        <mesh geometry={strip} raycast={noRaycast}>
          {material}
          <Edges geometry={strip} color={COLOR_POP} linewidth={1.5} />
        </mesh>
      </group>
    )
  }
  const { position, rotationY, width, height } = paintPatch(wall, side, cutHeight)
  return (
    <group position-y={base}>
      <mesh position={position} rotation-y={rotationY} raycast={noRaycast}>
        <boxGeometry args={[width, height, PATCH_DEPTH]} />
        {material}
        <Edges color={COLOR_POP} linewidth={1.5} />
      </mesh>
    </group>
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
