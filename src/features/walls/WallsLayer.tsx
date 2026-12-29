import { useFrame } from '@react-three/fiber'
import { useIsUnhandled } from '../../core/visibility'
import { useHouse } from '../../core/store'
import { isEditing, useUI } from '../../core/ui'
import { useWaits } from '../../scene/handled'
import { BendHandle } from './BendHandle'
import { cutWallIds } from './cutaway'
import { setCutWalls } from './cutStore'
import { DrawTool } from './DrawTool'
import { FacadeLayer } from '../facade/FacadeLayer'
import { PatternFaceHandles } from '../facade/card/facePlacing'
import { JunctionHandles } from './JunctionHandles'
import { WallArrows } from './WallArrows'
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

/** The bend handle of the selected wall in edit mode (SPEC v9 Q7); without it the wall has its bend among its arrows (WallArrows). */
function SelectedWallHandle() {
  const id = useUI((s) => (isEditing(s) && s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (id === null ? undefined : s.doc.walls[id]))
  // Keyed, so a drag never carries over to another wall. Any shown level's wall bends where it stands.
  const unhandled = useIsUnhandled('wall', wall)
  const waits = useWaits()
  return wall && !unhandled && !waits ? <BendHandle key={wall.id} wall={wall} /> : null
}

export function WallsLayer() {
  const tool = useUI((s) => s.tool)
  const levelId = useUI((s) => s.activeLevelId)
  return (
    <>
      <CutawayTracker />
      <WallMeshes />
      <FacadeLayer />
      {/* v36: the open pattern card's points, curves and band on the face (SPEC v36 rule 11). */}
      <PatternFaceHandles />
      <SelectedWallHandle />
      <JunctionHandles />
      <WallArrows />
      {/* Keyed by level too: a drag read on one level's floor must not land on another. */}
      {tool === 'wall' || tool === 'room' ? <DrawTool key={`${tool}:${levelId}`} kind={tool} /> : null}
    </>
  )
}
