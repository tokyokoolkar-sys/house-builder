import { useFrame } from '@react-three/fiber'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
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

export function WallsLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <CutawayTracker />
      <WallMeshes />
      {tool === 'wall' || tool === 'room' ? <DrawTool key={tool} kind={tool} /> : null}
    </>
  )
}
