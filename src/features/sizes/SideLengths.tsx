// The length of each side drawn so far, at its middle, the last one to the cursor (SPEC v14 rule 11). v57: none for a cursor that
// rests on the point set last.
import { distance } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { SceneLabel } from '../../scene/SceneLabel'
import { formatMetres, LABEL_LIFT } from '../walls/label'

/** below half of what a label's last figure says */
const NONE = 0.005

export function SideLengths({ points, y }: { points: readonly Vec2[]; y: number }) {
  return points.slice(1).map((to, i) => {
    const from = points[i]
    const length = distance(from, to)
    return length < NONE ? null : (
      <SceneLabel key={i} at={[(from.x + to.x) / 2, y + LABEL_LIFT, (from.z + to.z) / 2]}>
        {formatMetres(length)}
      </SceneLabel>
    )
  })
}
