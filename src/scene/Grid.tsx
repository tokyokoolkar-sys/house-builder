import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { GRID_Y, LOT_HALF, LOT_SIZE, SHAPE_GRID_STEP, WALL_GRID_STEP } from '../core/constants'
import { useUI } from '../core/ui'

/** Lines across the lot in both directions, at first, first + 1 m, … */
function gridGeometry(first: number): BufferGeometry {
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
  return (
    <group>
      <Lines first={-LOT_SIZE / 2} opacity={0.42} />
      {showHalf ? <Lines first={-LOT_SIZE / 2 + SHAPE_GRID_STEP} opacity={0.2} /> : null}
    </group>
  )
}
