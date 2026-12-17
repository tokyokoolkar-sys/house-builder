// v36 (SPEC v36 rule 14): a screen railing drawn: its one pattern laid out over the unfolded line, each stretch (v38:
// the line between its bends over RAILING_CORNER_TURN) drawing its part (PatternFace's window), the cells centred on the
// line. Its copies select the railing as a wall's select their wall, and an unseen box per segment keeps a screen with
// no copies selectable: drawn only for picking (no shadow, left out by the light and the outline, and by Measure, which
// picks under its own tool).
import { useMemo } from 'react'
import { Mesh } from 'three'
import { useLook } from '../../../core/look'
import { pickData } from '../../../core/pick'
import type { Railing } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { PatternFace } from '../../facade/pattern/PatternFace'
import { screenDraws } from './screenDraw'
import { screenBoxes } from './screenFace'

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
  const boxes = useMemo(() => screenBoxes(railing), [railing])
  const userData = useMemo(() => pickData({ selection: { kind: 'railing', id: railing.id }, part: 'body' }), [railing.id])
  // The face is laid out once for the whole screen, and each stretch draws its window of it (v36 E2 review).
  const drawKey = JSON.stringify([railing.kind, railing.facade, railing.nodes, railing.height, base])
  const draws = useMemo(
    () => screenDraws(railing, base),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `drawKey` holds every input by value
    [drawKey],
  )
  return (
    <>
      {draws.map((draw, i) => (
        <PatternFace
          key={i}
          pattern={draw.pattern}
          length={draw.face.length}
          height={draw.face.height}
          openings={draw.face.openings}
          frame={draw.frame}
          bend={draw.bend ?? undefined}
          look={look}
          keyPrefix={`screen:${railing.id}:${i}`}
          hit={{ on: pickable || painting, userData }}
          window={draw.window}
          twoSided
          drawn={draw.drawn}
        />
      ))}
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
