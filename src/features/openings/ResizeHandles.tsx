// The handles on a selected opening's edges: drag one to resize the hole.
import { useIsUnhandled } from '../../core/visibility'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Group, Mesh, Plane, Vector3, type Camera, type Intersection, type Ray, type Raycaster } from 'three'
import { OPENING_MIN_SIZE, ROUND_MAX, ROUND_MIN } from '../../core/constants'
import { bottomOf, levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { openingShape } from '../../core/openingShape'
import type { Id, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { handleColor, pixelsPerMetre } from '../../scene/handleLook'
import { useHandled } from '../../scene/handled'
import { HandleNumber } from '../../scene/HandleNumber'
import { HandleRim } from '../../scene/HandleRim'
import { shownPlace } from '../../scene/shownPlace'
import { sizeText } from '../../scene/typedSize'
import { bendsWithWall, openingPlacement } from '../walls'
import { cutHeight } from '../walls/cutStore'
import { widenedAt, type Ask } from './changed'
import { changeOpenings, placedOf } from './edit'
import { alongRunAt, alongRunNearRay, alongRunOnSurface, runOf } from './alongRun'
import { sizedAlong } from './cornerSnap'
import { isStraightRun, runLine } from './runLine'
import { isDragging } from './drag'
import { useOpeningGhost } from './ghostStore'
import { frameCentre, frameDepth } from './openingModel'
import { centreHeight, hiddenByCut } from './placement'
import { useOpeningCut } from './openingCut'
import { resizeEdges, type Edge } from './resize'
import { showSizes, useResizePreview } from './resizeStore'
import { clickSlop, touchScale } from '../../core/pointer'

const HANDLE_RADIUS = 0.09
/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
/** v57: what a typed width is held to, as the card's */
const WIDTH_RULE = { min: OPENING_MIN_SIZE, max: 10, step: 0.01 }
const DIAMETER_RULE = { min: ROUND_MIN, max: ROUND_MAX, step: 0.01 }
/** v57: how far a dot reaches with its rim, for its number to keep clear of */
const DOT_REACH_PX = 14
/** below this |cos| between the view ray and the wall's normal, the wall's plane is seen too edge-on to read */
const GRAZING = 0.35
const EDGE_ON = 0.1

const UP = new Vector3(0, 1, 0)
const hit = new Vector3()
const seen = new Vector3()

/** The handles are drawn over everything, so they are also picked before everything. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  for (const found of own) intersects.push({ ...found, distance: 0 })
}

interface Session {
  /** ends the drag; commit: true when the button was released, false when it is abandoned */
  end: (commit: boolean) => void
  edge: Edge
  /** fixed at the press, so the preview never moves the plane it is read from */
  plane: Plane
  /** metres along the wall from where the handle was drawn at the press to where it is */
  ahead: number
  from: { x: number; y: number }
  dragging: boolean
  /** what it asks of all that are selected, as shown last */
  ask: Ask | null
  /** why it goes no further has been said */
  told: boolean
}

function Handles({ ids, opening, wall }: { ids: readonly Id[]; opening: Opening; wall: Wall }) {
  const preview = useResizePreview((s) => (s.preview?.id === opening.id ? s.preview.placed : null))
  const { spec, offset } = preview ?? placedOf(opening)
  // v44 (SPEC v44 E2): the handles stand on, and read the pointer along, the opening's whole run, in its wall's frame;
  // on its wall alone that wall's own line.
  const doc = useHouse((s) => s.doc)
  const run = useMemo(() => runOf(doc, opening), [doc, opening])
  const line = useMemo(() => runLine(run.length ? run : [{ wall, from: 0, to: 0, reversed: false }]), [run, wall])
  // Glass on a curve is bent along it: its handles sit on the arc, in world coordinates, so the group is not turned.
  const bent = bendsWithWall(spec) && !(run.length && isStraightRun(run))
  const { center, rotationY } = bent ? { center: { x: 0, z: 0 }, rotationY: 0 } : openingPlacement(wall, offset, spec.width)
  // The frame's depth and where its centre stands off the line (SPEC v12 rule 12): the handles sit on its faces.
  const depth = frameDepth(wall, opening)
  const across = frameCentre(wall, opening)
  /** metres along the wall where an edge's handle stands: the arc ends of the opening, and its middle for top and bottom */
  const alongOf = (edge: Edge) => offset + (edge === 'start' ? -spec.width / 2 : edge === 'end' ? spec.width / 2 : 0)
  // The handles sit on the wall's level, the same base the opening itself is drawn at (v13: from the wall's bottom).
  const base = useHouse((s) => levelBase(s.doc, wall.levelId)) + bottomOf(wall)
  // Events can outrun renders, so the handlers read the ref.
  const session = useRef<Session | null>(null)
  const face = useRef<Group>(null)
  /** where along the wall the handles stand in the frame that is seen */
  const drawnAt = useRef<Record<Edge, number> | null>(null)
  const [hovered, setHovered] = useState<Edge | null>(null)
  const [held, setHeld] = useState<Edge | null>(null)

  useFrame(({ camera, size }) => {
    const group = face.current
    if (!group?.parent) return
    // On whichever face of the wall the camera is looking at.
    group.parent.updateWorldMatrix(true, false)
    if (bent) {
      // Each handle on whichever face of the wall the camera looks at, by the wall's own normal there.
      for (const mesh of group.children) {
        const at = alongOf(mesh.name.replace('resize-', '') as Edge)
        const [p, n] = [line.pointAt(at), line.leftNormalAt(at)]
        const left = (camera.position.x - p.x) * n.x + (camera.position.z - p.z) * n.z > 0 ? 1 : -1
        const reach = across + (left * depth) / 2
        mesh.position.x = p.x + n.x * reach
        mesh.position.z = p.z + n.z * reach
      }
    } else {
      const side = group.parent.worldToLocal(seen.copy(camera.position)).z < 0 ? -1 : 1
      // Local +z is the wall's right face, so the left normal's distance is minus z.
      group.position.z = -across + (side * depth) / 2
    }
    group.updateWorldMatrix(false, true)
    drawnAt.current = { start: alongOf('start'), end: alongOf('end'), top: offset, bottom: offset }
    // The scale is each mesh's own, so what can be picked grows with what is drawn.
    for (const mesh of group.children) {
      const depth = -mesh.getWorldPosition(seen).applyMatrix4(camera.matrixWorldInverse).z
      const metre = pixelsPerMetre(camera, size.height, depth)
      mesh.scale.setScalar(Math.max(1, HANDLE_MIN_PX * touchScale() / 2 / HANDLE_RADIUS / metre))
    }
  })

  useEffect(() => () => session.current?.end(false), [])
  useToolKey('Escape', () => session.current?.end(false))

  const press = (edge: Edge) => (event: ThreeEvent<PointerEvent>) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const { doc } = useHouse.getState()

    // The wall's vertical plane, through the pressed handle so that it stays under the cursor.
    // Seen nearly edge-on (top-down), the side edges are read on the level plane instead.
    // On a bent opening, the wall's own direction at that handle.
    const normal = bent ? line.leftNormalAt(alongOf(edge)) : null
    const across = normal ? new Vector3(normal.x, 0, normal.z) : new Vector3(Math.sin(rotationY), 0, Math.cos(rotationY))
    const level = (edge === 'start' || edge === 'end') && Math.abs(event.ray.direction.dot(across)) < GRAZING
    const through = event.eventObject.getWorldPosition(new Vector3())

    const end = (commit: boolean) => {
      const held = session.current
      if (!held) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      setHeld(null)
      useResizePreview.setState({ preview: null })
      // An undo or a delete during the drag changed the house under it: drop the drag.
      if (commit && held.ask && useHouse.getState().doc === doc) changeOpenings('Resize', ids, held.ask)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = {
      end,
      edge,
      plane: new Plane().setFromNormalAndCoplanarPoint(level ? UP : across, through),
      // The press may have kept a number that was typed: the pointer took hold of the handle where it was, and pulls it from where it now is.
      ahead: alongOf(edge) - (drawnAt.current?.[edge] ?? alongOf(edge)),
      from: { x: event.clientX, y: event.clientY },
      dragging: false,
      ask: null,
      told: false,
    }
    setHeld(edge)
  }

  /** A side's metres along a turning run under the pointer, or null where the plane through the handle reads it. */
  const turningRunAt = (ray: Ray, camera: Camera): number | null => {
    const committed = placedOf(opening).spec
    const height = base + centreHeight(committed)
    const band = [base - 0.5, base + committed.sill + committed.height + 0.5] as const
    const met = alongRunOnSurface(run, ray, () => band)
    if (met) return met.curved || met.facing >= GRAZING ? met.s : null
    // Off the walls: what hides the run is each wall as drawn, from its bottom to its top or its cut.
    const doc = useHouse.getState().doc
    const drawn = (one: Wall) => {
      const bottom = levelBase(doc, one.levelId) + bottomOf(one)
      return [bottom, bottom + cutHeight(one.id)] as const
    }
    return alongRunNearRay(run, ray, height, (camera as { isOrthographicCamera?: boolean }).isOrthographicCamera === true, drawn)
  }

  const move = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const held = session.current
    if (!held) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return held.end(false)
    held.dragging ||= Math.hypot(event.clientX - held.from.x, event.clientY - held.from.y) > clickSlop()
    if (!held.dragging) return
    const alongWall = held.edge === 'start' || held.edge === 'end'
    // v44 (SPEC v44 E2): along a run that turns, a side is read where the pointer meets the walls' faces, and off the
    // walls (past an end, above them) at the run's point in sight nearest the pointer on screen; over a straight wall seen
    // nearly edge-on, on the plane as on a straight run.
    const onSurface = alongWall && run.length && !isStraightRun(run) ? turningRunAt(event.ray, event.camera) : null
    // A ray that misses the plane, or runs along it, keeps the last size.
    if (onSurface === null && Math.abs(event.ray.direction.dot(held.plane.normal)) < EDGE_ON) return
    if (onSurface === null && !event.ray.intersectPlane(held.plane, hit)) return
    // A height is measured from the level's floor, not the lot's.
    const at = alongWall ? (onSurface ?? alongRunAt(run, { x: hit.x, z: hit.z })) + held.ahead : hit.y - base
    // Always from the committed opening, so each move stands on its own; a side near a corner snaps onto it.
    const placed = sizedAlong(useHouse.getState().doc, opening, held.edge, at)
    if (ids.length === 1) {
      held.ask = () => placed
      return useResizePreview.setState({ preview: { id: opening.id, placed } })
    }
    // v57 (SPEC v57 rule 26): each by as much, at the same side; where one can go no further all stay where they are.
    const { edge } = held
    const by = placed.spec.width - opening.width
    const ask: Ask = (own, doc) => (own.id === opening.id ? placed : edge === 'start' || edge === 'end' ? widenedAt(doc, own, edge, own.width + by) : placedOf(own))
    const problem = showSizes(ids, opening.id, placed, ask)
    if (!problem) held.ask = ask
    else if (!held.told) useUI.getState().toast(problem)
    held.told ||= problem !== null
  }

  const spots: Record<Edge, [x: number, y: number, z: number]> = bent
    ? {
        start: [line.pointAt(alongOf('start')).x, 0, line.pointAt(alongOf('start')).z],
        end: [line.pointAt(alongOf('end')).x, 0, line.pointAt(alongOf('end')).z],
        top: [line.pointAt(offset).x, spec.height / 2, line.pointAt(offset).z],
        bottom: [line.pointAt(offset).x, -spec.height / 2, line.pointAt(offset).z],
      }
    : {
        start: [-spec.width / 2, 0, 0],
        end: [spec.width / 2, 0, 0],
        top: [0, spec.height / 2, 0],
        bottom: [0, -spec.height / 2, 0],
      }

  // Only the sides: the head and the sill have their arrows (OpeningArrows).
  const sides = resizeEdges(spec.fill).filter((edge) => edge === 'start' || edge === 'end')

  /** v57 (SPEC v57 rule 14): the way off the opening along its wall, for a side's number to stand on. */
  const outOf = (edge: 'start' | 'end') => {
    const { x, z } = bent ? line.leftNormalAt(alongOf(edge)) : { x: -Math.sin(rotationY), z: -Math.cos(rotationY) }
    const by = edge === 'end' ? 1 : -1
    return { x: -z * by, y: 0, z: x * by }
  }
  const type = (edge: 'start' | 'end') => (width: number) => changeOpenings('Resize', ids, (own, doc) => widenedAt(doc, own, edge, width))
  // One measure all round: its number stands at the head (OpeningArrows), and here where it is pointed at.
  const round = openingShape(spec) === 'round'

  return (
    <group position={[center.x, base + centreHeight(spec), center.z]} rotation-y={rotationY}>
      <group ref={face}>
        {sides.map((edge) => (
          <mesh
            key={edge}
            name={`resize-${edge}`}
            position={spots[edge]}
            renderOrder={10}
            raycast={raycastFirst}
            onPointerDown={press(edge)}
            onPointerMove={move}
            onPointerOver={(event) => {
              event.stopPropagation()
              setHovered(edge)
            }}
            onPointerOut={() => setHovered((was) => (was === edge ? null : was))}
            // Otherwise whatever is behind hears the click and takes the selection.
            onClick={(event) => event.stopPropagation()}
          >
            <sphereGeometry args={[HANDLE_RADIUS, 20, 14]} />
            <meshBasicMaterial color={handleColor(hovered === edge || held === edge)} transparent depthTest={false} depthWrite={false} />
            <HandleRim shape="sphere" radius={HANDLE_RADIUS} renderOrder={10} />
          </mesh>
        ))}
        {sides.map((edge) => (
          <HandleNumber
            key={edge}
            name={`resize-${edge}`}
            word={round ? 'Diameter' : 'Width'}
            quiet={round}
            at={() => shownPlace(face.current?.getObjectByName(`resize-${edge}`) ?? null)}
            out={outOf(edge)}
            value={() => spec.width}
            rule={round ? DIAMETER_RULE : WIDTH_RULE}
            format={sizeText}
            reachPx={DOT_REACH_PX}
            pointed={hovered === edge}
            held={held === edge}
            onType={type(edge)}
            several={ids.length > 1}
          />
        ))}
      </group>
    </group>
  )
}

/**
 * The handles of the selected opening, under the select tool and out of edit mode only (SPEC v9 Q4). None while
 * the cutaway hides the opening or a move drag stands in for it. Unmounting (deselect, tool switch, edit mode)
 * abandons a drag. v57 (SPEC v57 rule 26): of several on the one selected last.
 */
export function ResizeHandles() {
  const ids = useHandled('opening')
  const id = ids.at(-1)
  const opening = useHouse((s) => (id === undefined ? undefined : s.doc.openings[id]))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const moving = useOpeningGhost((s) => (opening ? isDragging(s.ghost, opening.id, opening.offset) : false))
  const unhandled = useIsUnhandled('opening', opening)
  const cut = useOpeningCut(opening)
  if (!opening || !wall || moving || unhandled || hiddenByCut(opening, cut)) return null
  // Keyed, so a drag never carries over to another opening.
  return <Handles key={opening.id} ids={ids} opening={opening} wall={wall} />
}
