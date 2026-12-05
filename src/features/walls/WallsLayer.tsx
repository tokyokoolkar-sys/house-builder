import { useFrame } from '@react-three/fiber'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { BendHandle } from './BendHandle'
import { cutWallIds } from './cutaway'
import { setCutWalls } from './cutStore'
import { DrawTool } from './DrawTool'
import { WallMeshes } from './WallMeshes'

/** Follows the camera; walls re-render only when their own cut state flips. */
function CutawayTracker() {
  // In every mode, so the set is already right when the cutaway is switched on.
  useFrame(({ camera }) => {
    setCutWalls(cutWallIds(Object.values(useHouse.getState().doc.walls), camera.position))
  })
  return null
}

/** The bend handle of the selected wall, under the select tool only. */
function SelectedWallHandle() {
  const id = useUI((s) => (s.tool === 'select' && s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (id === null ? undefined : s.doc.walls[id]))
  // Keyed, so a drag never carries over to another wall.
  return wall ? <BendHandle key={wall.id} wall={wall} /> : null
}

export function WallsLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <CutawayTracker />
      <WallMeshes />
      <SelectedWallHandle />
      {tool === 'wall' || tool === 'room' ? <DrawTool key={tool} kind={tool} /> : null}
    </>
  )
}
