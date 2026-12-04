import { useFrame } from '@react-three/fiber'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { cutWallIds } from './cutaway'
import { setCutWalls } from './cutStore'
import { DrawTool } from './DrawTool'
import { WallMeshes } from './WallMeshes'

/** Follows the camera; walls re-render only when their own cut state flips. */
function CutawayTracker() {
  useFrame(({ camera }) => {
    if (useUI.getState().cutaway !== 'cutaway') return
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
