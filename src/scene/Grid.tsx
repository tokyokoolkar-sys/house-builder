import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, type Group } from 'three'
import { GRID_Y } from '../core/constants'
import { lotHalf } from '../core/lot'
import { activeLevel } from '../core/levels'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { levelFollowStep } from './cameraMove'
import { gridLines } from './gridLines'

/** Lines across the lot in both directions, every `step` metres, leaving out those every `skip`; the lot is `hx` by `hz` each way. */
function gridGeometry(hx: number, hz: number, step: number, skip?: number): BufferGeometry {
  // Lines sit at GRID_Y above the group's origin, which glides to the active level's floor.
  const points: number[] = []
  for (const x of gridLines(hx, step, skip)) points.push(x, GRID_Y, -hz, x, GRID_Y, hz)
  for (const z of gridLines(hz, step, skip)) points.push(-hx, GRID_Y, z, hx, GRID_Y, z)
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
}

const noRaycast = () => null

function Lines({ step, skip, opacity }: { step: number; skip?: number; opacity: number }) {
  // v19: across the doc's lot.
  const hx = useHouse((s) => lotHalf(s.doc).x)
  const hz = useHouse((s) => lotHalf(s.doc).z)
  const geometry = useMemo(() => gridGeometry(hx, hz, step, skip), [hx, hz, step, skip])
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
