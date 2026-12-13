// The white marker that says what a snap caught (SPEC v11 Q4): a dot on a wall end, a ring on a corner,
// a triangle on a midpoint, a short bar along a face, a dashed line along a guide. Drawn over everything,
// never picked. Shows whatever useSnapMark holds; tools clear it when their drag or draft ends.
import { Line } from '../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import { HANDLE_COLOR } from '../../core/constants'
import { useUI } from '../../core/ui'
import type { Vec2 } from '../../core/types'
import { useSnapMark } from './markStore'
import { useSnapRadius } from './useSnapRadius'

const noRaycast = () => null
/** a hair above the plane the catch was found on */
const LIFT = 0.02
/** how far a guide is drawn either side of the catch, in metres */
const GUIDE_REACH = 6

function along(line: [Vec2, Vec2]): Vec2 {
  const [a, b] = line
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
}

export function SnapMarker() {
  const hit = useSnapMark((s) => s.hit)
  // A safety net: a tool that is left mid-draft never leaves its marker behind.
  const tool = useUI((s) => s.tool)
  useEffect(() => useSnapMark.getState().show(null), [tool])
  const radiusAt = useSnapRadius()
  // Sized in pixels: the snap reach at that spot, so the marker reads the same at every zoom.
  const size = hit ? radiusAt(hit.at.x, hit.y, hit.at.z) * 0.5 : 0
  const points = useMemo(() => {
    if (!hit?.line || (hit.mark !== 'face' && hit.mark !== 'guide')) return null
    const d = along(hit.line)
    const reach = hit.mark === 'guide' ? GUIDE_REACH : size * 3
    const y = hit.y + LIFT
    return [
      [hit.at.x - d.x * reach, y, hit.at.z - d.z * reach],
      [hit.at.x + d.x * reach, y, hit.at.z + d.z * reach],
    ] as [number, number, number][]
  }, [hit, size])
  if (!hit) return null
  const position: [number, number, number] = [hit.at.x, hit.y + LIFT, hit.at.z]
  const material = <meshBasicMaterial color={HANDLE_COLOR} side={DoubleSide} depthTest={false} depthWrite={false} transparent />
  return (
    <group>
      {hit.mark === 'end' && (
        <mesh position={position} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={20}>
          <circleGeometry args={[size, 24]} />
          {material}
        </mesh>
      )}
      {hit.mark === 'corner' && (
        <mesh position={position} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={20}>
          <ringGeometry args={[size * 0.7, size * 1.1, 24]} />
          {material}
        </mesh>
      )}
      {hit.mark === 'mid' && (
        <mesh position={position} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={20}>
          <circleGeometry args={[size * 1.2, 3]} />
          {material}
        </mesh>
      )}
      {points && (
        <Line
          points={points}
          color={HANDLE_COLOR}
          lineWidth={2}
          dashed={hit.mark === 'guide'}
          dashSize={0.15}
          gapSize={0.1}
          depthTest={false}
          renderOrder={20}
          raycast={noRaycast}
        />
      )}
    </group>
  )
}
