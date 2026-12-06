import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, type Group } from 'three'
import { GRID_Y, LOT_HALF, LOT_SIZE, SHAPE_GRID_STEP, WALL_GRID_STEP } from '../core/constants'
import { activeLevel } from '../core/levels'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { levelFollowStep } from './cameraMove'

/** Lines across the lot in both directions, at first, first + 1 m, … */
function gridGeometry(first: number): BufferGeometry {
  // Lines sit at GRID_Y above the group's origin, which glides to the active level's floor.
  const points: number[] = []
  for (let v = first; v <= LOT_HALF; v += WALL_GRID_STEP) {
    points.push(v, GRID_Y, -LOT_HALF, v, GRID_Y, LOT_HALF)
    points.push(-LOT_HALF, GRID_Y, v, LOT_HALF, GRID_Y, v)
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
}

const noRaycast = () => null

function Lines({ first, opacity }: { first: number; opacity: number }) {
  const geometry = useMemo(() => gridGeometry(first), [first])
  return (
    <lineSegments geometry={geometry} raycast={noRaycast}>
      <lineBasicMaterial color="#fff8e6" transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  )
}

export function Grid() {
  // The floor and roof tools snap to half metres, so show them then.
  const showHalf = useUI((s) => s.tool === 'floor' || s.tool === 'roof')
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
      <Lines first={-LOT_SIZE / 2} opacity={0.42} />
      {showHalf ? <Lines first={-LOT_SIZE / 2 + SHAPE_GRID_STEP} opacity={0.2} /> : null}
    </group>
  )
}
