// The junction dots (SPEC v9 Q12): in edit mode one at each end of every selected wall, v57 without it at the ends of the one
// that is selected alone (SPEC v57 rule 17). Dragging one
// moves that point and every wall of the level that ends there; it lands as a moved group does, or the
// ghost goes red and nothing changes.
import { Html } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Plane, Vector3, type Mesh } from 'three'
import { clampToLot } from '../../core/lot'
import { IDENTITY, type Clip } from '../../core/group'
import { usePlacing } from '../../core/groupActions'
import { bottomOf, levelBase, useActiveLevel, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { HouseDoc, Id, Selection, Vec2, Wall } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { GroupGhost } from '../../scene/GroupGhost'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { useInCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { HandleRim } from '../../scene/HandleRim'
import { keepClick } from '../../scene/handleSession'
import { raycastFirst } from '../../scene/pickFirst'
import { cutHeight, useCutStore } from './cutStore'
import { wallGrid } from './drawing'
import { junctionLabel, movedWalls, moveJunction, selectedJunctions, wallsEndingAt, type Junction } from './junction'
import { LABEL_LIFT, labelStyle } from './label'
import { samePoint } from './planar'
import { clearSnapMark, eventSnapRadius, snapPlanPoint } from '../snapping'
import { clickSlop, touchScale } from '../../core/pointer'

/** a dot is this many pixels across, whatever the distance */
const DOT_PX = 14
/** the dot in its own units: a sphere one across, which the frame loop sizes to DOT_PX */
const DOT_RADIUS = 0.5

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

/** The moved walls as a see-through group, red where the move cannot be made, and the lengths they would have. */
function Preview({ levelId, from, to, lift }: { levelId: Id; from: Vec2; to: Vec2; lift: number }) {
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
    return { clip, invalid: 'error' in moveJunction(doc, levelId, from, to), label: junctionLabel(walls) }
  }, [doc, levelId, from, to])
  if (shown.clip.walls.length === 0) return null

  return (
    <>
      <GroupGhost clip={shown.clip} placement={IDENTITY} invalid={shown.invalid} />
      {/* zIndexRange keeps the label under the HUD. */}
      <Html position={[to.x, lift + LABEL_LIFT, to.z]} center zIndexRange={[0, 0]} style={labelStyle}>
        {shown.label}
      </Html>
    </>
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
  /** the wall whose end it is */
  wallId: Id
  crowd: HandleCrowd
  rank: number
}

function JunctionDot({ junction, levelId, base, among }: { junction: Junction; levelId: Id; base: number; among?: Among }) {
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
      if (commit && finished.to && useHouse.getState().doc === finished.doc) applyMove(levelId, point, finished.to, among?.wallId)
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
      {to ? <Preview levelId={levelId} from={point} to={to} lift={base + top} /> : null}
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

/** The dots of the selected walls of the active level. Keyed by level and point, so a drag never carries over to another. */
function Dots() {
  const { id: levelId, base } = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected)
  const junctions = useMemo(
    () => selectedJunctions(doc, levelId, selected.filter((one) => one.kind === 'wall').map((one) => one.id)),
    [doc, levelId, selected],
  )
  return junctions.map((junction) => (
    <JunctionDot key={`${levelId}:${junction.point.x},${junction.point.z}`} junction={junction} levelId={levelId} base={base} />
  ))
}

/** v57 (SPEC v57 rules 16 and 17): the two ends of the wall selected alone, among its other handles. */
export function WallEnds({ wall, crowd, rank }: { wall: Wall; crowd: HandleCrowd; rank: number }) {
  const { base } = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const among = useMemo(() => ({ wallId: wall.id, crowd, rank }), [wall.id, crowd, rank])
  return selectedJunctions(doc, wall.levelId, [wall.id]).map((junction) => (
    <JunctionDot key={`${junction.point.x},${junction.point.z}`} junction={junction} levelId={wall.levelId} base={base} among={among} />
  ))
}

export function JunctionHandles() {
  const editing = useEditing()
  // A group on its way to being placed has the pointer.
  const placing = usePlacing((s) => s.placing !== null)
  return editing && !placing ? <Dots /> : null
}
