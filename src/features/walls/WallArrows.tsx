// The selected wall's height arrow (SPEC v7 Q2): up, from its top a quarter of the way along. While held, the wall's
// new top shows as a ghost over (or inside) the wall; one commit on release, through its run.
import { useMemo, useState } from 'react'
import { BoxGeometry, Quaternion, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useLevelPlace, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Wall } from '../../core/types'
import { wallThickness } from '../../core/wallFaces'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { formatMetres } from './label'
import { heightRange, setWallHeight, wallHeightProblem } from './wallHeight'
import { wallLength, wallPointAt, wallPolyline } from './wallMath'

const GHOST_OPACITY = 0.35
/** where along the wall the height arrow stands, as a share of its length */
const ARROW_ALONG = 0.25
const noRaycast = () => null

/** One box per stretch of the wall, from `from` to `to` metres above its floor. */
function Ghost({ wall, from, to }: { wall: Wall; from: number; to: number }) {
  const boxes = useMemo(() => {
    const line = wallPolyline(wall)
    return line.slice(1).map((b, i) => {
      const a = line[i]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(a.z - b.z, b.x - a.x))
      // v12: over the body, which may sit off the line towards its left normal.
      const shift = (wall.offset ?? 0) / (length || 1)
      const middle = [(a.x + b.x) / 2 + (b.z - a.z) * shift, (a.z + b.z) / 2 - (b.x - a.x) * shift] as const
      return { key: i, length, turn, middle }
    })
  }, [wall])
  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), [])
  const [low, high] = from < to ? [from, to] : [to, from]
  return (
    <>
      {boxes.map(({ key, length, turn, middle }) => (
        <mesh
          key={key}
          geometry={geometry}
          position={[middle[0], (low + high) / 2, middle[1]]}
          quaternion={turn}
          scale={[Math.max(length, 1e-3), Math.max(high - low, 1e-3), wallThickness(wall) * 1.02]}
          renderOrder={9}
          raycast={noRaycast}
        >
          <meshBasicMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

function Arrow({ wall }: { wall: Wall }) {
  const doc = useHouse((s) => s.doc)
  const { base, relation } = useLevelPlace(wall.levelId)
  // The height being dragged to, or null while nothing is held.
  const [draft, setDraft] = useState<number | null>(null)
  const top = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  const shown = draft ?? top
  // A quarter of the way along, not the middle: the bend handle sits on the middle of the top and
  // would take the press (handles are picked by the nearest centre).
  const mid = wallPointAt(wall, wallLength(wall) * ARROW_ALONG)
  // Handles belong to the active level; the levels below only show.
  if (relation !== 'active') return null
  return (
    <>
      {draft !== null ? <Ghost wall={wall} from={base + top} to={base + draft} /> : null}
      <ArrowHandle
        name="height"
        at={{ x: mid.x, y: base + shown, z: mid.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={top}
        rule={{ min, max, ...METRE_STEPS }}
        format={formatMetres}
        onDrag={(value) => {
          const problem = wallHeightProblem(useHouse.getState().doc, wall.id, value)
          if (problem) return problem
          setDraft(value)
        }}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setWallHeight(wall.id, value)
        }}
        label="Change wall height"
      />
    </>
  )
}

/**
 * The arrow of the selected wall, under the select tool and out of edit mode only (SPEC v9 Q4); keyed, so a drag
 * never carries over to another wall.
 */
export function WallArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (id === null ? undefined : s.doc.walls[id]))
  return wall ? <Arrow key={wall.id} wall={wall} /> : null
}
