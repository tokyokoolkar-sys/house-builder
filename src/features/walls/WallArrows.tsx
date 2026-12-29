// The selected wall's handles. The height arrow (SPEC v7 Q2): up, from its top a quarter of the way along, or where it has room
// (roomyPlace). While held, the wall's new top shows as a ghost over (or inside) the wall; one commit on release, through its run.
// v57 (SPEC v57 rule 16): with it how high the wall stands, its thickness, its bend and its two ends, all in one crowd.
import { useAnyUnhandled } from '../../core/visibility'
import { useMemo, useState } from 'react'
import { BoxGeometry, Quaternion, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { usePlacing } from '../../core/groupActions'
import { bottomOf, levelBase, useLevelPlace, wallBaseMax, wallTop } from '../../core/levels'
import { BASE_STEP, setBase, wallBasesProblem } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Wall } from '../../core/types'
import { useEditing } from '../../core/ui'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN, wallSides, wallThickness } from '../../core/wallFaces'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS, type Point3 } from '../../scene/arrowMath'
import { ALWAYS, useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { commonReach, tidied, useHandled } from '../../scene/handled'
import { sizeText, thinText } from '../../scene/typedSize'
import { BendHandle } from './BendHandle'
import { useWallCutHeight } from './cutStore'
import { useRoomyPlace } from './roomyPlace'
import { WallEnds } from './JunctionHandles'
import { heightRange, setWallHeight, stopText, wallHeightProblem } from './wallHeight'
import { wallLeftNormalAt, wallLength, wallPointAt, wallPolyline } from './wallMath'
import { outsideSide, setWallThickness, withThickness } from './thickness'

const GHOST_OPACITY = 0.35
/** v57: and the arrow for how high it stands, clear of that one, the bend and the ends seen from above */
const STANDS_ALONG = 0.75
/**
 * Where along the wall the height arrow stands, as a share of its length, and v57 how far over its top it starts, on screen. A quarter
 * along, from either end, not the middle: the bend handle sits on the middle of the top. Over the middle only where a lift is no help:
 * seen from above.
 */
const HEIGHT_PLACES = [
  { along: 0.25, gapPx: 0 },
  { along: 0.25, gapPx: 26 },
  { along: 0.25, gapPx: 44 },
  { along: 0.75, gapPx: 26 },
  { along: 0.75, gapPx: 44 },
  { along: 0.25, gapPx: 70 },
  { along: 0.5, gapPx: 26 },
  { along: 0.5, gapPx: 70 },
] as const
/**
 * Where up the wall the thickness arrow is, as a share of its height, and v57 how far out it starts, on screen: clear of the bend, which
 * is right behind it seen from above. Lower where it would meet an end from behind the wall.
 */
const THICKNESS_PLACES = [
  { up: 0.5, gapPx: 22 },
  { up: 0.25, gapPx: 22 },
  { up: 0, gapPx: 22 },
  { up: 0, gapPx: 8 },
] as const
/** v57: how far over the wall's foot the middle of that arrow is, on screen */
const STANDS_GAP_PX = 26
/** v57: which stay where two come too close (SPEC v55 rule 32): what was always there, then the ends, for they are used most */
const RANK = { height: ALWAYS, thickness: ALWAYS, end: 2, bend: 1, stands: 0 }
const UP = { x: 0, y: 1, z: 0 }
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

/** The walls a handle changes, the one it stands on last (SPEC v57 rule 26): all by as much, each from its own size. */
interface ArrowProps {
  walls: readonly Wall[]
  crowd: HandleCrowd
}

const idsOf = (walls: readonly Wall[]) => walls.map(({ id }) => id)

/** What is typed for several is given to each. */
const typed = (walls: readonly Wall[], type: (ids: readonly Id[], size: number) => unknown) =>
  walls.length > 1 ? { several: true, onType: (size: number) => void type(idsOf(walls), size) } : {}

/** v57: the wall's two ends as its dots mark them, on its top as it is drawn, which may be cut. */
function useWallEnds(wall: Wall): Point3[] {
  const y = useLevelPlace(wall.levelId).base + bottomOf(wall) + useWallCutHeight(wall.id)
  return [{ ...wall.a, y }, { ...wall.b, y }]
}

/** v57 (SPEC v57 rule 14): what is offered under the thickness while one types */
const THICKNESSES = [0.1, 0.15, 0.2, 0.3]
const THICKNESS_STEPS = { step: 0.01, fineStep: 0.001 } as const

/**
 * The thickness arrow (SPEC v12 rule 9): out of the wall's outside face (the one with no room; the left face
 * when neither or both sides have one), halfway along and halfway up. It points into the wall, so dragging it in
 * makes the wall thicker, and the outside face stays where it is (rule 10).
 */
function ThicknessArrow({ walls, crowd }: ArrowProps) {
  const wall = walls[walls.length - 1]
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
  // v13 (SPEC rule 19): out of the outside face; pulling out thickens the wall, which still grows inwards.
  const direction = { x: normal.x * outward, y: 0, z: normal.z * outward }
  const places = THICKNESS_PLACES.map(({ up, gapPx }) => ({ at: { x: face.x, y: base + bottom + (top - bottom) * up, z: face.z }, gapPx }))
  const { at, gapPx } = useRoomyPlace(places, direction, useWallEnds(wall), draft !== null)
  return (
    <>
      {draft !== null
        ? walls.map((one) => {
            const { thickness, offset } = withThickness(doc, one, wallThickness(one) + draft - wallThickness(wall))
            const foot = levelBase(doc, one.levelId)
            return <Ghost key={one.id} wall={one} from={foot + bottomOf(one)} to={foot + wallTop(doc, one)} thickness={thickness} offset={offset ?? 0} />
          })
        : null}
      <ArrowHandle
        name="thickness"
        crowd={crowd}
        rank={RANK.thickness}
        gapPx={gapPx}
        at={at}
        direction={direction}
        value={wallThickness(wall)}
        rule={{ ...commonReach(walls.map((one) => ({ value: wallThickness(one), min: WALL_THICKNESS_MIN, max: WALL_THICKNESS_MAX }))), ...THICKNESS_STEPS }}
        format={thinText}
        number={{ picks: THICKNESSES, rule: { min: WALL_THICKNESS_MIN, max: WALL_THICKNESS_MAX, step: THICKNESS_STEPS.fineStep }, ...typed(walls, setWallThickness) }}
        onDrag={(value) => setDraft(value)}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setWallThickness(idsOf(walls), (own) => own + value - wallThickness(wall))
        }}
        label="Change wall thickness"
      />
    </>
  )
}

function HeightArrow({ walls, crowd }: ArrowProps) {
  const wall = walls[walls.length - 1]
  const doc = useHouse((s) => s.doc)
  const { base } = useLevelPlace(wall.levelId)
  // The height being dragged to, or null while nothing is held.
  const [draft, setDraft] = useState<number | null>(null)
  const top = wallTop(doc, wall)
  const range = (one: Wall) => {
    const [min, max] = heightRange(doc, one)
    return { min, max }
  }
  const shown = draft ?? top
  const places = HEIGHT_PLACES.map(({ along, gapPx }) => {
    const { x, z } = wallPointAt(wall, wallLength(wall) * along)
    return { at: { x, y: base + shown, z }, gapPx }
  })
  const { at, gapPx } = useRoomyPlace(places, UP, useWallEnds(wall), draft !== null)
  const by = (value: number) => (one: Wall, house: HouseDoc) => (one.id === wall.id ? value : tidied(wallTop(house, one) + value - top))
  const normal = wallLeftNormalAt(wall, wallLength(wall) / 2)
  return (
    <>
      {draft !== null
        ? walls.map((one) => {
            const from = levelBase(doc, one.levelId) + wallTop(doc, one)
            return <Ghost key={one.id} wall={one} from={from} to={from + draft - top} />
          })
        : null}
      <ArrowHandle
        name="height"
        crowd={crowd}
        rank={RANK.height}
        gapPx={gapPx}
        at={at}
        direction={UP}
        value={top}
        rule={{ ...commonReach(walls.map((one) => ({ value: wallTop(doc, one), ...range(one) }))), ...METRE_STEPS }}
        format={sizeText}
        // On a storey's top it says so, as the card did. Seen from above it stands off the wall.
        number={{ text: (value) => stopText(doc, wall, value), aside: { x: normal.x, y: 0, z: normal.z }, rule: { ...range(wall), step: METRE_STEPS.fineStep }, ...typed(walls, setWallHeight) }}
        onDrag={(value) => {
          const problem = wallHeightProblem(doc, idsOf(walls), by(value))
          if (problem) return problem
          setDraft(value)
        }}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setWallHeight(idsOf(walls), by(value))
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
function StandsArrow({ walls, crowd }: ArrowProps) {
  const wall = walls[walls.length - 1]
  const doc = useHouse((s) => s.doc)
  const max = wallBaseMax(doc, wall)
  const { base } = useLevelPlace(wall.levelId)
  const [draft, setDraft] = useState<number | null>(null)
  const bottom = bottomOf(wall)
  const foot = wallPointAt(wall, wallLength(wall) * STANDS_ALONG)
  const normal = wallLeftNormalAt(wall, wallLength(wall) * STANDS_ALONG)
  return (
    <>
      {draft !== null
        ? walls.map((one) => {
            const from = levelBase(doc, one.levelId) + bottomOf(one)
            return <Ghost key={one.id} wall={one} from={from} to={from + draft - bottom} />
          })
        : null}
      <ArrowHandle
        name="stands"
        shape="double"
        crowd={crowd}
        rank={RANK.stands}
        at={{ x: foot.x, y: base + (draft ?? bottom), z: foot.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        gapPx={STANDS_GAP_PX}
        value={bottom}
        rule={{ ...commonReach(walls.map((one) => ({ value: bottomOf(one), min: 0, max: wallBaseMax(doc, one) }))), step: BASE_STEP, fineStep: BASE_STEP }}
        format={sizeText}
        number={{ word: 'Stands at', named: true, aside: { x: normal.x, y: 0, z: normal.z }, rule: { min: 0, max, step: BASE_STEP }, ...typed(walls, (ids, size) => setBase('wall', ids, size)) }}
        onDrag={(value) => {
          const problem = wallBasesProblem(doc, walls, (one) => bottomOf(one) + value - bottom)
          if (problem) return problem
          setDraft(value)
        }}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) setBase('wall', idsOf(walls), (own) => own + value - bottom)
        }}
        label="Change where the wall stands"
      />
    </>
  )
}

function Handles({ walls }: { walls: readonly Wall[] }) {
  const crowd = useHandleCrowd()
  const wall = walls[walls.length - 1]
  const { relation } = useLevelPlace(wall.levelId)
  const editing = useEditing()
  // v57: a wall of a storey below has its sizes nowhere else (SPEC v57 rule 36). What stands over the active level is not drawn.
  if (relation === 'above') return null
  // Where a wall ends and how it bends are its own: no two have them alike. In edit mode both are points already (WallsLayer).
  const points = walls.length === 1 && !editing
  return (
    <>
      {points ? <WallEnds wall={wall} crowd={crowd} rank={RANK.end} /> : null}
      <HeightArrow walls={walls} crowd={crowd} />
      {points ? <BendHandle wall={wall} crowd={crowd} rank={RANK.bend} /> : null}
      <ThicknessArrow walls={walls} crowd={crowd} />
      <StandsArrow walls={walls} crowd={crowd} />
    </>
  )
}

/**
 * The handles of the selected wall, v57 (SPEC v57 rule 26) of several on the last, under the select tool; keyed, so a drag never
 * carries over to another wall.
 */
export function WallArrows() {
  const ids = useHandled('wall')
  const stored = useHouse((s) => s.doc.walls)
  const walls = useMemo(() => ids.flatMap((id) => stored[id] ?? []), [ids, stored])
  const unhandled = useAnyUnhandled('wall', walls)
  // A group on its way to being placed has the pointer.
  const placing = usePlacing((s) => s.placing !== null)
  return walls.length > 0 && !unhandled && !placing ? <Handles key={walls[walls.length - 1].id} walls={walls} /> : null
}
