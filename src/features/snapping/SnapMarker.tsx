// The white marker that says what a snap caught (SPEC v11 Q4, v42 S5): a dot on a wall end, a ring on a corner,
// a triangle on a midpoint, the whole wall along a wall's line, a short bar along a face, a short dashed bar along a
// part's edge, a dashed line along a guide; both lines where two cross. Each shape has a dark outline under it, so it
// reads on a light wall top as on the grass (v42: a wall's line lies along the wall's top). Drawn over everything,
// never picked. Shows whatever useSnapMark holds; tools clear it when their drag or draft ends.
import { Line } from '../../scene/lines/Line'
import { useEffect, useMemo } from 'react'
import { DoubleSide } from 'three'
import { HANDLE_COLOR } from '../../core/constants'
import { useUI } from '../../core/ui'
import { markerLines } from './markerLines'
import { useSnapMark } from './markStore'
import { useSnapRadius } from './useSnapRadius'

const noRaycast = () => null
/** a hair above the plane the catch was found on */
const LIFT = 0.02
/** the outline under the white: the app's ink (as the elevation marks) */
const OUTLINE_COLOR = '#3a3632'

export function SnapMarker() {
  const hit = useSnapMark((s) => s.hit)
  // A safety net: a tool that is left mid-draft never leaves its marker behind.
  const tool = useUI((s) => s.tool)
  useEffect(() => useSnapMark.getState().show(null), [tool])
  const radiusAt = useSnapRadius()
  // Sized in pixels: the snap reach at that spot, so the marker reads the same at every zoom.
  const size = hit ? radiusAt(hit.at.x, hit.y, hit.at.z) * 0.5 : 0
  const lines = useMemo(() => {
    if (!hit) return []
    const y = hit.y + LIFT
    return markerLines(hit, size).map(({ points, dashed }) => ({ dashed, points: points.map((p) => [p.x, y, p.z] as [number, number, number]) }))
  }, [hit, size])
  if (!hit) return null
  const position: [number, number, number] = [hit.at.x, hit.y + LIFT, hit.at.z]
  const material = (color: string) => <meshBasicMaterial color={color} side={DoubleSide} depthTest={false} depthWrite={false} transparent />
  // The outline is the same shape a little larger, drawn first.
  const pad = size * 0.25
  const point = (outline: boolean) => (
    <mesh position={position} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={outline ? 19 : 20}>
      {hit.mark === 'end' && <circleGeometry args={[size + (outline ? pad : 0), 24]} />}
      {hit.mark === 'corner' && <ringGeometry args={[size * 0.7 - (outline ? pad : 0), size * 1.1 + (outline ? pad : 0), 24]} />}
      {hit.mark === 'mid' && <circleGeometry args={[size * 1.2 + (outline ? pad * 2 : 0), 3]} />}
      {material(outline ? OUTLINE_COLOR : HANDLE_COLOR)}
    </mesh>
  )
  const isPoint = hit.mark === 'end' || hit.mark === 'corner' || hit.mark === 'mid'
  return (
    <group>
      {isPoint && point(true)}
      {isPoint && point(false)}
      {lines.flatMap(({ points, dashed }, i) =>
        [true, false].map((outline) => (
          <Line
            key={`${i}${outline ? 'o' : ''}`}
            points={points}
            color={outline ? OUTLINE_COLOR : HANDLE_COLOR}
            lineWidth={outline ? 5 : 2}
            dashed={dashed}
            dashSize={0.15}
            gapSize={0.1}
            depthTest={false}
            renderOrder={outline ? 19 : 20}
            raycast={noRaycast}
          />
        )),
      )}
    </group>
  )
}
