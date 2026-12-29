// The junction dots (SPEC v9 Q12): in edit mode one at each end of every selected wall, v57 without it at the ends of the one
// that is selected alone (SPEC v57 rule 17). Dragging one
// moves that point and every wall of the level that ends there; it lands as a moved group does, or the
// ghost goes red and nothing changes.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { Plane, Vector3, type Mesh } from 'three'
import { clampToLot } from '../../core/lot'
import { IDENTITY, type Clip } from '../../core/group'
import { usePlacing } from '../../core/groupActions'
import { bottomOf, levelBase, useActiveLevel, useLevelPlace, wallTop } from '../../core/levels'
import { FREE_STEP } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { HouseDoc, Id, Selection, Vec2, Wall } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { GroupGhost } from '../../scene/GroupGhost'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { useInCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { HandleNumber } from '../../scene/HandleNumber'
import { HandleRim } from '../../scene/HandleRim'
import { keepClick } from '../../scene/handleSession'
import { raycastFirst } from '../../scene/pickFirst'
import { shownPlace } from '../../scene/shownPlace'
import { sizeText } from '../../scene/typedSize'
import { cutHeight, useCutStore } from './cutStore'
import { wallGrid } from './drawing'
import { arcLength } from './arc'
import { endForLength, junctionLabel, lengthsTo, MIN_WALL, movedWalls, moveJunction, selectedJunctions, wallsEndingAt, type Junction } from './junction'
import { samePoint } from './planar'
import { clearSnapMark, eventSnapRadius, snapPlanPoint } from '../snapping'
import { clickSlop, touchScale } from '../../core/pointer'

/** a dot is this many pixels across, whatever the distance */
const DOT_PX = 14
/** the dot in its own units: a sphere one across, which the frame loop sizes to DOT_PX */
const DOT_RADIUS = 0.5
/** v57: how far from its middle a dot reaches on screen, its rim with it: its number stands clear of that */
const DOT_REACH_PX = 10
const UP = { x: 0, y: 1, z: 0 }

// The drag plane: the level's floor, moved to the dragged level before each use.
const floor = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const seen = new Vector3()

function subscribeToCuts(changed: () => void): () => void {
  const stops = [useUI.subscribe(changed), useCutStore.subscribe(changed), useHouse.subscribe(changed)]
  return () => stops.forEach((stop) => stop())
}

/**
 * How high above their floor these walls are drawn now, the tallest of them: a dot that walls of two heights share
 * stands on the higher. v13: a wall's cut height counts from its bottom, which may stand on a platform.
 */
function drawnTop(wallId: Id): number {
  const wall = useHouse.getState().doc.walls[wallId]
  return cutHeight(wallId) + (wall ? bottomOf(wall) : 0)
}
const useTop = (wallIds: readonly Id[]): number => useSyncExternalStore(subscribeToCuts, () => Math.max(...wallIds.map(drawnTop)))

/**
 * Moves the junction as one undo step, or says why not, and selects the walls that now carry the point; v57: `keep`, the wall whose
 * end was dragged without edit mode, stays the selected one, and so keeps its handles.
 */
function applyMove(levelId: Id, from: Vec2, to: Vec2, keep?: Id): void {
  const { doc, commit } = useHouse.getState()
  const result = moveJunction(doc, levelId, from, to)
  if ('error' in result) return useUI.getState().toast(result.error)
  // Put back where it started: nothing to write.
  if (result.doc === doc) return
  commit('Move wall point', (draft) => {
    draft.walls = result.doc.walls
    draft.openings = result.doc.openings
    draft.shapes = result.doc.shapes
    // A member wall split or joined stays in its repeat (SPEC v13 rule 15).
    draft.repeats = result.doc.repeats
  })
  // A commit that was refused (view mode) leaves the house, and so the selection, as it was.
  if (useHouse.getState().doc === doc) return
  // A wall that was split or joined where it landed may be there no more.
  if (keep !== undefined && Object.hasOwn(result.doc.walls, keep)) return
  const carrying = wallsEndingAt(result.doc, levelId, to).map(({ wallId }): Selection => ({ kind: 'wall', id: wallId }))
  useUI.getState().setSelected(carrying)
}

/** The moved walls as a see-through group, red where the move cannot be made. */
function Preview({ levelId, from, to }: { levelId: Id; from: Vec2; to: Vec2 }) {
  const doc = useHouse((s) => s.doc)
  const shown = useMemo(() => {
    const walls = movedWalls(doc, levelId, from, to)
    const tall = walls.filter((wall) => wall.height !== undefined || wall.heightTo !== undefined)
    const clip: Clip = {
      levels: [],
      walls,
      openings: [],
      floors: [],
      roofs: [],
      columns: [],
      stairs: [],
      voids: [],
      rooms: [],
      wallTops: Object.fromEntries(tall.map((wall) => [wall.id, wallTop(doc, wall)])),
      customColors: [],
    }
    return { clip, invalid: 'error' in moveJunction(doc, levelId, from, to) }
  }, [doc, levelId, from, to])
  if (shown.clip.walls.length === 0) return null
  return <GroupGhost clip={shown.clip} placement={IDENTITY} invalid={shown.invalid} />
}

/**
 * v57 (SPEC v57 rules 14 and 16): the number at a dot. At the end of the one wall selected it is that wall's length, and a typed one
 * moves this end along the wall, as a drag there would; while a corner is dragged it tells every wall that goes with it. The dot of a
 * point of several walls, in edit mode, has no size of its own, and tells only that.
 */
function DotNumber({ junction, levelId, to, wallId, dot, pointed, held }: { junction: Junction; levelId: Id; to: Vec2 | null; wallId?: Id; dot: RefObject<Mesh | null>; pointed: boolean; held: boolean }) {
  const doc = useHouse((s) => s.doc)
  const { point } = junction
  const own = wallId === undefined ? undefined : doc.walls[wallId]
  // Its own first, then those that share the corner.
  const moved = useMemo(() => {
    const walls = to ? movedWalls(doc, levelId, point, to) : []
    return walls.sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id))
  }, [doc, levelId, point, to, own?.id])
  const now = moved.find(({ id }) => id === own?.id) ?? own
  const end = now && samePoint(own!.a, point) ? 'a' : 'b'
  const [from, here] = now ? (end === 'a' ? [now.b, now.a] : [now.a, now.b]) : [point, point]
  const lengths = useMemo(() => (own ? lengthsTo(doc, own, end) : { min: MIN_WALL, max: Infinity }), [doc, own, end])
  return (
    <HandleNumber
      name={own ? `end:${end}` : 'junction'}
      word="Length"
      at={() => shownPlace(dot.current)}
      out={now ? { x: here.x - from.x, y: 0, z: here.z - from.z } : UP}
      reachPx={DOT_REACH_PX * touchScale()}
      value={() => (now ? arcLength(now) : null)}
      rule={{ ...lengths, step: FREE_STEP }}
      format={sizeText}
      text={() => (moved.length > (own ? 1 : 0) ? junctionLabel(moved) : null)}
      pointed={pointed}
      held={held}
      onType={own && ((length) => applyMove(levelId, point, endForLength(own, end, length), own.id))}
    />
  )
}

interface Session {
  /** commit: true when the button was released, false when the drag is abandoned */
  end: (commit: boolean) => void
  /** where the press was on screen */
  from: { x: number; y: number }
  /** the house the drag began on: if it changes, the drag no longer means what it did */
  doc: HouseDoc
  /** where the pointer met the floor at the press */
  grab: Vec2
  /** where the junction is held; null until the press has travelled */
  to: Vec2 | null
}

/** What a dot has when it stands among a wall's other handles. */
interface Among {
  crowd: HandleCrowd
  rank: number
}

/** `wallId`: the one wall selected, whose end it is. */
function JunctionDot({ junction, levelId, base, wallId, among }: { junction: Junction; levelId: Id; base: number; wallId?: Id; among?: Among }) {
  const { point, wallIds } = junction
  const top = useTop(wallIds)
  // Events can outrun renders, so the handlers read the ref; the state is what is drawn.
  const session = useRef<Session | null>(null)
  const [to, setTo] = useState<Vec2 | null>(null)
  /** the walls that move with the point, from the press on */
  const moving = useRef<ReadonlySet<Id>>(new Set())
  const [hovered, setHovered] = useState(false)
  const [held, setHeld] = useState(false)
  const dot = useRef<Mesh>(null)
  useInCrowd(among?.crowd, among?.rank ?? 0, dot, dot, held)
  const at = to ?? point

  // The scale is the mesh's own, so what can be picked is what is drawn.
  useFrame(({ camera, size }) => {
    const mesh = dot.current
    if (!mesh) return
    // How far in front of the camera, and what a metre there covers on screen.
    const depth = -seen.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    mesh.scale.setScalar(DOT_PX * touchScale() / metre)
  })

  // Unmounting (deselect, leaving edit mode, another level) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])
  // Asked first, so that Select does not drop the selection with the drag.
  useToolKey(
    'Escape',
    () => {
      if (!session.current) return false
      session.current.end(false)
      return true
    },
    true,
  )

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const { doc } = useHouse.getState()
    floor.constant = -levelBase(doc, levelId)
    // A ray that misses the floor cannot say where the drag starts.
    if (!event.ray.intersectPlane(floor, hit)) return
    const grab = { x: hit.x, z: hit.z }
    moving.current = new Set(wallsEndingAt(doc, levelId, point).map(({ wallId }) => wallId))
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)

    const end = (commit: boolean) => {
      const finished = session.current
      if (!finished) return
      session.current = null
      clearSnapMark()
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      setTo(null)
      setHeld(false)
      target.releasePointerCapture(event.pointerId)
      if (!commit || finished.to !== null) keepClick(event)
      if (commit && finished.to && useHouse.getState().doc === finished.doc) applyMove(levelId, point, finished.to, among && wallId)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, doc, grab, to: null }
    setHeld(true)
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const current = session.current
    if (!current) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return current.end(false)
    // Undone, loaded or changed some other way mid-drag: the point may not be there any more.
    if (useHouse.getState().doc !== current.doc) return current.end(false)
    if (current.to === null && Math.hypot(event.clientX - current.from.x, event.clientY - current.from.y) <= clickSlop()) return
    floor.constant = -levelBase(current.doc, levelId)
    // A ray that misses the floor keeps the last point.
    if (!event.ray.intersectPlane(floor, hit)) return
    // The dot is at the wall top, so under the pointer the floor lies elsewhere in a tilted view: the junction
    // moves by what the pointer has moved on the floor, as a dragged group does, and does not jump to it.
    const candidate = { x: point.x + hit.x - current.grab.x, z: point.z + hit.z - current.grab.z }
    // Shift or not, the nearest grid point, or an object caught: with several walls here there is no ray to lock to.
    // The walls that move with the point never catch it (SPEC v11 rule 2): v57, all that end there, not only the selected.
    const next = clampToLot(
      current.doc,
      snapPlanPoint({
        point: candidate,
        y: base + top,
        levelId,
        radius: eventSnapRadius(event, candidate, base + top),
        ctrlKey: event.ctrlKey,
        profile: 'walls',
        exclude: moving.current,
        grid: wallGrid,
      }),
    )
    if (current.to && samePoint(next, current.to)) return
    current.to = next
    setTo(next)
  }

  return (
    <>
      {to ? <Preview levelId={levelId} from={point} to={to} /> : null}
      <DotNumber junction={junction} levelId={levelId} to={to} wallId={wallId} dot={dot} pointed={hovered} held={held} />
      <mesh
        ref={dot}
        name="junction-handle"
        position={[at.x, base + top, at.z]}
        renderOrder={10}
        raycast={raycastFirst}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
        // Otherwise the ground behind hears the click and drops the selection.
        onClick={(event) => event.stopPropagation()}
      >
        <sphereGeometry args={[DOT_RADIUS, 20, 14]} />
        <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
        <HandleRim shape="sphere" radius={DOT_RADIUS} renderOrder={10} />
      </mesh>
    </>
  )
}

/**
 * The dots of the selected walls of the active level, v57 of one selected alone also on a storey below, where its other handles are too.
 * Keyed by level and point, so a drag never carries over to another.
 */
function Dots() {
  const active = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const [one] = selected
  const wallId = selected.length === 1 && one.kind === 'wall' && Object.hasOwn(doc.walls, one.id) ? one.id : undefined
  const place = useLevelPlace(wallId === undefined ? active.id : doc.walls[wallId].levelId)
  const [levelId, base] = wallId === undefined || place.relation === 'above' ? [active.id, active.base] : [doc.walls[wallId].levelId, place.base]
  const junctions = useMemo(
    () => selectedJunctions(doc, levelId, selected.filter((one) => one.kind === 'wall').map((one) => one.id)),
    [doc, levelId, selected],
  )
  return junctions.map((junction) => (
    <JunctionDot key={`${levelId}:${junction.point.x},${junction.point.z}`} junction={junction} levelId={levelId} base={base} wallId={wallId} />
  ))
}

/** v57 (SPEC v57 rules 16 and 17): the two ends of the wall selected alone, among its other handles. */
export function WallEnds({ wall, crowd, rank }: { wall: Wall; crowd: HandleCrowd; rank: number }) {
  const { base } = useLevelPlace(wall.levelId)
  const doc = useHouse((s) => s.doc)
  const among = useMemo(() => ({ crowd, rank }), [crowd, rank])
  return selectedJunctions(doc, wall.levelId, [wall.id]).map((junction) => (
    <JunctionDot key={`${junction.point.x},${junction.point.z}`} junction={junction} levelId={wall.levelId} base={base} wallId={wall.id} among={among} />
  ))
}

export function JunctionHandles() {
  const editing = useEditing()
  // A group on its way to being placed has the pointer.
  const placing = usePlacing((s) => s.placing !== null)
  return editing && !placing ? <Dots /> : null
}
