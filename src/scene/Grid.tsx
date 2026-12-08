import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, type Group } from 'three'
import { GRID_Y, LOT_HALF } from '../core/constants'
import { activeLevel } from '../core/levels'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { levelFollowStep } from './cameraMove'
import { gridLines } from './gridLines'

/** Lines across the lot in both directions, every `step` metres, leaving out those every `skip`. */
function gridGeometry(step: number, skip?: number): BufferGeometry {
  // Lines sit at GRID_Y above the group's origin, which glides to the active level's floor.
  const points: number[] = []
  for (const v of gridLines(step, skip)) {
    points.push(v, GRID_Y, -LOT_HALF, v, GRID_Y, LOT_HALF)
    points.push(-LOT_HALF, GRID_Y, v, LOT_HALF, GRID_Y, v)
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
}

const noRaycast = () => null

function Lines({ step, skip, opacity }: { step: number; skip?: number; opacity: number }) {
  const geometry = useMemo(() => gridGeometry(step, skip), [step, skip])
  // A new grid size builds new lines; the old ones would stay on the GPU.
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <lineSegments geometry={geometry} raycast={noRaycast}>
      <lineBasicMaterial color="#fff8e6" transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  )
}

export function Grid() {
  // The lines follow the wall step. The floor and roof tools snap to the points step, so show that
  // too while they are in hand, where it is finer (SPEC v9 Q16).
  const sizes = useUI((s) => s.gridSizes)
  const showFine = useUI((s) => s.tool === 'floor' || s.tool === 'roof') && sizes.shape < sizes.wall
  const groupRef = useRef<Group>(null)

  // Glides to the active level's floor at the camera's follow rate, so grid and camera rise together.
  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    const { base } = activeLevel(useHouse.getState().doc, useUI.getState().activeLevelId)
    group.position.y += levelFollowStep(base - group.position.y, delta)
  })

  return (
    <group ref={groupRef}>
      <Lines step={sizes.wall} opacity={0.42} />
      {showFine ? <Lines step={sizes.shape} skip={sizes.wall} opacity={0.2} /> : null}
    </group>
  )
}
