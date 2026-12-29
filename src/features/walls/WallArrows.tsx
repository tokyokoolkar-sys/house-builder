// The selected wall's handles. The height arrow (SPEC v7 Q2): up, from its top a quarter of the way along. While held, the wall's
// new top shows as a ghost over (or inside) the wall; one commit on release, through its run. v57 (SPEC v57 rule 16): with it how
// high the wall stands, its thickness, its bend and its two ends, all in one crowd.
import { useIsUnhandled } from '../../core/visibility'
import { useMemo, useState } from 'react'
import { BoxGeometry, Quaternion, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { usePlacing } from '../../core/groupActions'
import { bottomOf, useLevelPlace, wallBaseMax, wallTop } from '../../core/levels'
import { BASE_STEP, baseProblem, setBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Wall } from '../../core/types'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN, wallSides, wallThickness } from '../../core/wallFaces'
import { useUI } from '../../core/ui'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { BendHandle } from './BendHandle'
import { WallEnds } from './JunctionHandles'
import { formatMetres } from './label'
import { heightRange, setWallHeight, wallHeightProblem } from './wallHeight'
import { wallLeftNormalAt, wallLength, wallPointAt, wallPolyline } from './wallMath'
import { outsideSide, setWallThickness, withThickness } from './thickness'

const GHOST_OPACITY = 0.35
/** where along the wall the height arrow stands, as a share of its length */
const ARROW_ALONG = 0.25
/** v57: and the arrow for how high it stands, clear of that one, the bend and the ends seen from above */
const STANDS_ALONG = 0.75
/** v57: on a wall shorter than this, metres, the height arrow stands clear over the ends, which would have its room */
const SHORT_WALL = 1
const OVER_ENDS_PX = 26
/** v57: how far over the wall's foot the middle of that arrow is, on screen */
const STANDS_GAP_PX = 26
/** v57: which stay where two come too close, the highest first: what is used most (SPEC v55 rule 32) */
const RANK = { end: 4, height: 3, bend: 2, thickness: 1, stands: 0 }
const noRaycast = () => null

/** One box per stretch of the wall, from `from` to `to` metres above its floor. */
function Ghost({ wall, from, to, thickness = wallThickness(wall), offset = wall.offset ?? 0 }: { wall: Wall; from: number; to: number; thickness?: number; offset?: number }) {
  const boxes = useMemo(() => {
    const line = wallPolyline(wall)
    return line.slice(1).map((b, i) => {
      const a = line[i]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(a.z - b.z, b.x - a.x))
      // v12: over the body, which may sit off the line towards its left normal.
      const shift = offset / (length || 1)
      const middle = [(a.x + b.x) / 2 + (b.z - a.z) * shift, (a.z + b.z) / 2 - (b.x - a.x) * shift] as const
      return { key: i, length, turn, middle }
    })
  }, [wall, offset])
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
          scale={[Math.max(length, 1e-3), Math.max(high - low, 1e-3), thickness * 1.02]}
          renderOrder={9}
          raycast={noRaycast}
        >
          <meshBasicMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

/** Centimetres, as the thickness arrow's label reads. */
const centimetres = (metres: number) => `${Math.round(metres * 100)} cm`
const formatCentimetres = centimetres
const THICKNESS_STEPS = { step: 0.01, fineStep: 0.001 } as const

/**
 * The thickness arrow (SPEC v12 rule 9): out of the wall's outside face (the one with no room; the left face
 * when neither or both sides have one), halfway along and halfway up. It points into the wall, so dragging it in
 * makes the wall thicker, and the outside face stays where it is (rule 10).
 */
function ThicknessArrow({ wall, crowd }: { wall: Wall; crowd: HandleCrowd }) {
  const doc = useHouse((s) => s.doc)
  const { base } = useLevelPlace(wall.levelId)
  // The thickness being dragged to, or null while nothing is held.
  const [draft, setDraft] = useState<number | null>(null)
  const length = wallLength(wall)
  const middle = wallPointAt(wall, length / 2)
  const normal = wallLeftNormalAt(wall, length / 2)
  const outside = outsideSide(doc, wall) ?? 'left'
  const outward = outside === 'left' ? 1 : -1
  const reach = wallSides(wall)[outside]
  const top = wallTop(doc, wall)
  // v13: the body runs from the wall's bottom (on a platform) to its top.
  const bottom = bottomOf(wall)
  const face = { x: middle.x + normal.x * outward * reach, z: middle.z + normal.z * outward * reach }
  const held = draft === null ? null : withThickness(doc, wall, draft)
  return (
    <>
      {draft !== null ? <Ghost wall={wall} from={base + bottom} to={base + top} thickness={draft} offset={held?.offset ?? 0} /> : null}
      <ArrowHandle
        name="thickness"
        crowd={crowd}
        rank={RANK.thickness}
        // Clear of the bend, which is right behind it seen from above.
        gapPx={HANDLE_GAP_PX}
        at={{ x: face.x, y: base + (bottom + top) / 2, z: face.z }}
        // v13 (SPEC rule 19): out of the outside face; pulling out thickens the wall, which still grows inwards.
        direction={{ x: normal.x * outward, y: 0, z: normal.z * outward }}
        value={wallThickness(wall)}
        rule={{ min: WALL_THICKNESS_MIN, max: WALL_THICKNESS_MAX, ...THICKNESS_STEPS }}
        format={formatCentimetres}
        onDrag={(value) => setDraft(value)}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setWallThickness(wall.id, value)
        }}
        label="Change wall thickness"
      />
    </>
  )
}

function Arrow({ wall, crowd }: { wall: Wall; crowd: HandleCrowd }) {
  const doc = useHouse((s) => s.doc)
  const { base } = useLevelPlace(wall.levelId)
  // The height being dragged to, or null while nothing is held.
  const [draft, setDraft] = useState<number | null>(null)
  const top = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  const shown = draft ?? top
  // A quarter of the way along, not the middle: the bend handle sits on the middle of the top and
  // would take the press (handles are picked by the nearest centre).
  const mid = wallPointAt(wall, wallLength(wall) * ARROW_ALONG)
  return (
    <>
      {draft !== null ? <Ghost wall={wall} from={base + top} to={base + draft} /> : null}
      <ArrowHandle
        name="height"
        crowd={crowd}
        rank={RANK.height}
        gapPx={wallLength(wall) < SHORT_WALL ? OVER_ENDS_PX : 0}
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
 * v57 (SPEC v57 rule 16): how high the wall stands, the card's "Stands at" (SPEC v13 rule 10): an arrow both ways at its foot. Its top
 * stays, so what goes from the wall, or comes to it, shows as a ghost. By the field's steps with Alt too: a bottom is stored so.
 */
function StandsArrow({ wall, crowd }: { wall: Wall; crowd: HandleCrowd }) {
  const max = useHouse((s) => wallBaseMax(s.doc, wall))
  const { base } = useLevelPlace(wall.levelId)
  const [draft, setDraft] = useState<number | null>(null)
  const bottom = bottomOf(wall)
  const foot = wallPointAt(wall, wallLength(wall) * STANDS_ALONG)
  return (
    <>
      {draft !== null ? <Ghost wall={wall} from={base + bottom} to={base + draft} /> : null}
      <ArrowHandle
        name="stands"
        shape="double"
        crowd={crowd}
        rank={RANK.stands}
        at={{ x: foot.x, y: base + (draft ?? bottom), z: foot.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        gapPx={STANDS_GAP_PX}
        value={bottom}
        rule={{ min: 0, max, step: BASE_STEP, fineStep: BASE_STEP }}
        format={formatMetres}
        onDrag={(value) => {
          const problem = baseProblem(useHouse.getState().doc, 'wall', wall.id, value)
          if (problem) return problem
          setDraft(value)
        }}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setBase('wall', wall.id, value)
        }}
        label="Change where the wall stands"
      />
    </>
  )
}

function Handles({ wall }: { wall: Wall }) {
  const crowd = useHandleCrowd()
  const { relation } = useLevelPlace(wall.levelId)
  // Handles belong to the active level; the levels below only show.
  if (relation !== 'active') return null
  return (
    <>
      <WallEnds wall={wall} crowd={crowd} rank={RANK.end} />
      <Arrow wall={wall} crowd={crowd} />
      <BendHandle wall={wall} crowd={crowd} rank={RANK.bend} />
      <ThicknessArrow wall={wall} crowd={crowd} />
      <StandsArrow wall={wall} crowd={crowd} />
    </>
  )
}

/**
 * The handles of the wall selected alone, under the select tool and out of edit mode only (SPEC v9 Q4); keyed, so a drag
 * never carries over to another wall.
 */
export function WallArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'wall' ? s.selection.id : null))
  const wall = useHouse((s) => (id === null ? undefined : s.doc.walls[id]))
  const unhandled = useIsUnhandled('wall', wall)
  // A group on its way to being placed has the pointer.
  const placing = usePlacing((s) => s.placing !== null)
  return wall && !unhandled && !placing ? <Handles key={wall.id} wall={wall} /> : null
}
