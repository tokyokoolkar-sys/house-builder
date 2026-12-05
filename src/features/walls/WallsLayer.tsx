import { useFrame } from '@react-three/fiber'
import { useActiveLevel } from '../../core/levels'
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
    // Only the active level is cut, and its own walls say where its centre is.
    const { activeLevelId } = useUI.getState()
    const walls = Object.values(useHouse.getState().doc.walls).filter((wall) => wall.levelId === activeLevelId)
    setCutWalls(cutWallIds(walls, camera.position))
  })
  return null
}

/** The bend handle of the selected wall, under the select tool only. */
function SelectedWallHandle() {
  const id = useUI((s) => (s.tool === 'select' && s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (id === null ? undefined : s.doc.walls[id]))
  const levelId = useActiveLevel().id
  // Keyed, so a drag never carries over to another wall.
  return wall?.levelId === levelId ? <BendHandle key={wall.id} wall={wall} /> : null
}

export function WallsLayer() {
  const tool = useUI((s) => s.tool)
  const levelId = useUI((s) => s.activeLevelId)
  return (
    <>
      <CutawayTracker />
      <WallMeshes />
      <SelectedWallHandle />
      {/* Keyed by level too: a drag read on one level's floor must not land on another. */}
      {tool === 'wall' || tool === 'room' ? <DrawTool key={`${tool}:${levelId}`} kind={tool} /> : null}
    </>
  )
}
