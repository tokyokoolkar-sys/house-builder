// v36 (SPEC v36 rule 14): a screen railing drawn: its one pattern laid out over the unfolded line, each segment drawing
// its stretch (PatternFace's window), the cells centred on the line. Its copies select the railing as a wall's select
// their wall, and an unseen box per segment keeps a screen with no copies selectable: drawn only for picking (no
// shadow, left out by the light and the outline, and by Measure, which picks under its own tool).
import { useMemo } from 'react'
import { Mesh } from 'three'
import { useLook } from '../../../core/look'
import { pickData } from '../../../core/pick'
import type { Railing } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { PatternFace } from '../../facade/pattern/PatternFace'
import { windowedLayout } from '../../facade/pattern/windowLayout'
import { segmentMatrix } from './screenDraw'
import { screenBoxes, screenFace, screenPattern, screenSegments } from './screenFace'

const noRaycast = () => null

interface ScreenViewProps {
  railing: Railing
  /** world height of the railing's foot */
  base: number
  /** the copies meet rays (select and measure; the brush's paint tool too, read here) */
  pickable: boolean
  /** the pick boxes meet rays (select only) */
  selecting: boolean
}

export function ScreenView({ railing, base, pickable, selecting }: ScreenViewProps) {
  const look = useLook()
  // The brush paints a screen's pattern (SPEC v36 rule 8), so its copies meet the paint tool's rays too.
  const painting = useUI((s) => s.tool === 'paint')
  const pattern = useMemo(() => screenPattern(railing), [railing])
  const face = screenFace(railing)
  const segments = useMemo(() => screenSegments(railing.nodes), [railing.nodes])
  const boxes = useMemo(() => screenBoxes(railing), [railing])
  const userData = useMemo(() => pickData({ selection: { kind: 'railing', id: railing.id }, part: 'body' }), [railing.id])
  const depth = pattern?.cell.d ?? 0
  const frames = useMemo(() => segments.map((segment) => segmentMatrix(segment, base, depth)), [segments, base, depth])
  // The face is laid out once for the whole screen, and each segment draws its window of it (v36 E2 review).
  const windows = useMemo(() => segments.map((segment) => ({ x0: segment.s0, x1: segment.s1 })), [segments])
  const layoutKey = JSON.stringify([pattern, face, windows])
  const layout = useMemo(
    () => (pattern && face.height > 0 ? windowedLayout(pattern, face, windows) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `layoutKey` holds every input by value
    [layoutKey],
  )
  return (
    <>
      {pattern && layout
        ? segments.map((segment, i) => (
            <PatternFace
              key={i}
              pattern={pattern}
              length={face.length}
              height={face.height}
              openings={face.openings}
              frame={frames[i]}
              look={look}
              keyPrefix={`screen:${railing.id}:${i}`}
              hit={{ on: pickable || painting, userData }}
              window={{ x0: segment.s0, x1: segment.s1 }}
              twoSided
              drawn={layout.windows[i]}
            />
          ))
        : null}
      {boxes.map((box, i) => (
        <mesh
          key={`pick:${i}`}
          name="screen-pick"
          position={[box.x, base + box.y, box.z]}
          rotation-y={box.yaw}
          raycast={selecting ? Mesh.prototype.raycast : noRaycast}
          userData={userData}
        >
          <boxGeometry args={[box.length, box.height, box.thickness]} />
          <meshBasicMaterial visible={false} />
        </mesh>
      ))}
    </>
  )
}
