// The railing tool (SPEC v15 rules 6 and 14, SPEC v55 rule 48). With no point set, the edge of a floor, platform or flat roof
// under the pointer lights up and a click lays a railing along all of it; a press that moves draws one straight piece; a click
// anywhere else sets the first point of one drawn point by point: a double-click or Enter finishes, Esc drops the points,
// Backspace takes the last one back, and a typed length (Wall's keys) puts the next point that far along from the last,
// towards the cursor. Points snap to what the object snap catches, then to the corners and edges of the level's floors and
// flat roofs. Mounted only while the tool is active.
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { InstancedMesh, MeshStandardMaterial, Plane, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { SizeBox } from '../sizes/SizeBox'
import { useHouse } from '../../core/store'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { useGroundPointer } from '../../scene/groundPointer'
import { Line } from '../../scene/lines/Line'
import { railingBoxes } from './railingGeometry'
import { solidOutlines } from './railingBody'
import { railingBaseAt } from './railingPlace'
import { useView } from '../../core/view'
import { solidBodyGeometry } from './solidBodyGeometry'
import { screenBoxes } from './screen/screenFace'
import { addEdgeRailing, finishRailing } from './railingEdit'
import { addPoint, clearPoints, removeLastPoint, useRailingDraft } from './railingDraft'
import { railingSnap } from './railingSnap'
import { groupBySize, groupGeometry, placeInstances, type SizedGroup } from './railingInstances'
import { kindOfLook } from './railingLook'
import { useRailingSettings } from './railingSettings'
import { edgeLit, letGo, type RailingPress } from './railingDraw'
import { edgeCandidates, nearestEdge, type EdgeCandidate } from './railingEdges'
import { pastClickSlop } from '../stairs/stairDrag'
import { clickSlop, doubleTap, fromFinger, tapAllowed } from '../../core/pointer'

const GHOST_OPACITY = 0.6
const noRaycast = () => null
const GHOST_MATERIAL = new MeshStandardMaterial({ color: COLOR_POP, transparent: true, opacity: GHOST_OPACITY, depthWrite: false })

/** One size of the ghost's boxes, as instances (a long fence's ghost is thousands of boards). */
function GhostInstances({ group, base }: { group: SizedGroup; base: number }) {
  const ref = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => groupGeometry(group), [group.shape, group.length, group.height, group.thickness]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(() => {
    if (ref.current) placeInstances(ref.current, group.boxes, base)
  }, [group, base])
  return <instancedMesh ref={ref} args={[geometry, GHOST_MATERIAL, group.boxes.length]} raycast={noRaycast} />
}

/** The points plus the pointer's spot, drawn as the railing would be. */
function Ghost({ points, cursor, foot }: { points: readonly Vec2[]; cursor: Vec2 | null; foot: number }) {
  const { look, height } = useRailingSettings()
  const kind = kindOfLook(look)
  const nodes = cursor ? [...points, cursor] : [...points]
  // v36: a screen's ghost is its face along the line (its pattern comes once it is placed).
  const level = useActiveLevel()
  const base = foot
  // v42 (R2-R5): a solid ghost shows the body as it will stand, fitted to the house as drawn (repeat copies included), at
  // the base it will be placed at.
  const view = useView((v) => v)
  const nodesKey = JSON.stringify(nodes)
  const body = useMemo(
    () => (kind === 'solid' && nodes.length >= 2 ? solidOutlines(view, { levelId: level.id, nodes, base: railingBaseAt(useHouse.getState().doc, level.id, nodes[0]) }) : null),
    [kind, view, level.id, nodesKey], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const bodyGeometry = useMemo(() => (body ? solidBodyGeometry(body, height) : null), [body, height])
  useLayoutEffect(() => () => bodyGeometry?.dispose(), [bodyGeometry])
  const boxes = nodes.length < 2 || body ? [] : kind === 'screen' ? screenBoxes({ nodes, kind, height }) : railingBoxes({ nodes, kind, height })
  return (
    <group>
      {points.map((p, i) => (
        <mesh key={i} position={[p.x, base + height, p.z]} raycast={noRaycast}>
          <boxGeometry args={[0.08, 0.08, 0.08]} />
          <meshStandardMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
        </mesh>
      ))}
      {bodyGeometry && <mesh geometry={bodyGeometry} material={GHOST_MATERIAL} position-y={base} raycast={noRaycast} />}
      {groupBySize(boxes).map((group) => (
        <GhostInstances key={group.key + '|' + group.boxes.length} group={group} base={base} />
      ))}
    </group>
  )
}

/** The lit edge is drawn this far above its surface, so it never flickers into it. */
const LIFT = 0.02
/** a corner is the drawn one, so points stand where the edge is, when the two heights are this near */
const SAME_HEIGHT = 0.05

const plane = new Plane(new Vector3(0, 1, 0), 0)
const spot = new Vector3()

const samePoint = (a: Vec2 | null, b: Vec2 | null) => a === b || (a !== null && b !== null && a.x === b.x && a.z === b.z)

/** The edge a click would rail, lit where it is drawn. */
function LitEdge({ edge }: { edge: EdgeCandidate }) {
  const line = useMemo(() => edge.nodes.map((p): [number, number, number] => [p.x, edge.y + LIFT, p.z]), [edge])
  return <Line points={line} color={COLOR_POP} lineWidth={4} raycast={noRaycast} />
}

/** What the pointer is on: the edge that is lit, or none, and where a point would land. */
interface Aim {
  edge: EdgeCandidate | null
  at: Vec2
}

interface Press extends RailingPress {
  /** where the pointer is now, on the plane the press is on */
  to: Vec2
  client: { x: number; y: number }
}

/** What is drawn: the first point of a straight piece being pulled, the edge it began on or the one lit, and the pointer's spot. */
interface Shown {
  from: Vec2 | null
  edge: EdgeCandidate | null
  cursor: Vec2 | null
}
const NOTHING: Shown = { from: null, edge: null, cursor: null }

export function RailingTool() {
  const points = useRailingDraft((s) => s.points)
  const [shown, setShown] = useState<Shown>(NOTHING)
  const { from, edge, cursor } = shown
  const active = useActiveLevel()
  const radiusAt = useSnapRadius()
  const get = useThree((s) => s.get)
  // Links go to the parts as stored, never a repeat's copy.
  const doc = useHouse((s) => s.doc)
  const candidates = useMemo(() => edgeCandidates(doc, active.id), [doc, active.id])
  const press = useRef<Press | null>(null)
  /** a finger has no hover: once it lifts no edge is lit until the next press */
  const lifted = useRef(false)
  // Ctrl turns object snapping off; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)

  /** A point caught as points are, on the edge's own height when there is one. */
  const snap = (point: Vec2, ctrlKey: boolean, on: EdgeCandidate | null = null) => {
    const y = on?.y ?? active.base
    return railingSnap(point, on?.levelId ?? active.id, { y, radius: radiusAt(point.x, y, point.z), ctrlKey })
  }
  /** Where the pointer is on the edge's height; `point` is where it is on the level's floor. */
  const onHeightOf = (on: EdgeCandidate | null, point: Vec2): Vec2 => {
    if (!on || on.y === active.base) return point
    plane.constant = -on.y
    return get().raycaster.ray.intersectPlane(plane, spot) ? { x: spot.x, z: spot.z } : point
  }
  /** The edge under the pointer, as the canvas last saw it (a press's own position, for a tap with no hover before it). */
  const near = (): EdgeCandidate | null => {
    const { camera, pointer, size } = get()
    const project = (x: number, y: number, z: number) => {
      spot.set(x, y, z).project(camera)
      return Math.abs(spot.z) > 1 ? null : { x: ((spot.x + 1) / 2) * size.width, y: ((1 - spot.y) / 2) * size.height }
    }
    return nearestEdge(candidates, project, { x: ((pointer.x + 1) / 2) * size.width, y: ((1 - pointer.y) / 2) * size.height })
  }
  /** A corner a point would catch, where one drawn from there stands at that height too. */
  const isCorner = (at: Vec2, on: EdgeCandidate) =>
    candidates.some(({ nodes }) => samePoint(nodes[0], at) || samePoint(nodes[nodes.length - 1], at)) &&
    Math.abs(active.base + railingBaseAt(doc, active.id, at) - on.y) < SAME_HEIGHT
  const aim = (point: Vec2, ctrlKey: boolean): Aim => {
    const drawing = useRailingDraft.getState().points.length > 0
    const close = drawing || ctrlKey ? null : near()
    const at = snap(onHeightOf(close, point), ctrlKey, close)
    const lit = edgeLit(close, { drawing, ctrlKey, corner: close !== null && isCorner(at, close) })
    // What is lit says enough: no mark of where a point would land.
    if (lit) clearSnapMark()
    return { edge: lit, at }
  }
  /** Where a straight piece ends: caught as a point is, and on the lot, off which a drag may be let go. */
  const endOf = (held: Press) => shortenToLot(useHouse.getState().doc, held.from, snap(held.to, ctrl.current, held.edge))

  const release = () => {
    const held = press.current
    press.current = null
    const laid = held && letGo(held, held.dragged ? endOf(held) : held.from)
    if (laid?.lay === 'edge') addEdgeRailing(laid.edge.along)
    else if (laid?.lay === 'piece') finishRailing(laid.nodes, laid.edge ?? undefined)
    else if (laid) addPoint(laid.at)
  }
  const latest = useRef(release)
  useEffect(() => {
    latest.current = release
  })
  // On the window, so a release anywhere ends the drag, even above the horizon. A press that never moved is the click's.
  const released = useCallback((event: PointerEvent) => {
    if (event.button !== 0) return
    lifted.current = fromFinger(event)
    if (!tapAllowed(event)) press.current = null
    else if (press.current?.dragged) latest.current()
  }, [])
  // v20 rule 2: a second finger landing gives the press up.
  const cancelled = useCallback(() => void (press.current = null), [])
  useEffect(() => {
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    return () => {
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      clearPoints()
      clearSnapMark()
    }
  }, [released, cancelled])

  const pointer = useGroundPointer(active.base, {
    onDown: (point, event) => {
      lifted.current = false
      ctrl.current = event.nativeEvent.ctrlKey
      if (!tapAllowed(event) || useRailingDraft.getState().points.length > 0) return
      const { at, edge: lit } = aim(point, ctrl.current)
      press.current = { from: at, to: at, edge: lit, dragged: false, client: { x: event.clientX, y: event.clientY } }
    },
    onMove: (point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
      if (!fromFinger(event)) lifted.current = false
      const held = press.current
      if (!held) return
      // The button is no longer down, so the release went unseen: give the press up.
      if (!(event.buttons & 1)) return void (press.current = null)
      held.to = onHeightOf(held.edge, point)
      held.dragged ||= pastClickSlop(held.client, event)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return void (press.current = null)
      ctrl.current = event.nativeEvent.ctrlKey
      // The second press of a double-click finishes, at the point the first one set, and does nothing after a click on an edge.
      // A finger finishes on its double-tap alone (v20 rule 1): its count says nothing of how far apart the two taps were.
      if (fromFinger(event) ? doubleTap(event) : event.nativeEvent.detail >= 2) {
        press.current = null
        finishRailing(useRailingDraft.getState().points)
        return
      }
      if (useRailingDraft.getState().points.length > 0) addPoint(snap(point, ctrl.current))
      else release()
    },
  })

  // A typed length places the next point from the last one, towards the cursor (SPEC v14 rule 11).
  useTypedSize(points.length > 0)
  const placeSized = (length: number) => {
    const last = points[points.length - 1]
    addPoint(shortenToLot(useHouse.getState().doc, last, pointAlong(last, cursor ?? last, length)))
    clearTypedSize()
  }

  useToolKey('Enter', () => {
    const size = currentTypedSize()
    if (size && points.length > 0) {
      placeSized(size.a)
      return true
    }
    if (points.length === 0) return false
    finishRailing(useRailingDraft.getState().points)
    return true
  })
  useToolKey('Escape', () => {
    if (press.current) {
      press.current = null
      return true
    }
    if (sizeKey('Escape')) return true
    if (points.length === 0) return false
    clearPoints()
    return true
  })
  useToolKey('Backspace', () => {
    if (sizeKey('Backspace')) return true
    if (points.length === 0) return false
    removeLastPoint()
    return true
  })

  // Read per frame: moves stop at the HUD and off the lot, and what is shown must go when the pointer does.
  useFrame(() => {
    const held = press.current
    const point = pointer.current
    let next = NOTHING
    if (held) next = held.dragged ? { from: held.from, edge: held.edge, cursor: endOf(held) } : { from: null, edge: held.edge, cursor: held.from }
    else if (point && useUI.getState().pointerWorld !== null) {
      const { edge: lit, at } = aim(point, ctrl.current)
      next = { from: null, edge: lifted.current ? null : lit, cursor: at }
    }
    // The candidates are made once per doc, so the same edge is the same object until the doc changes (an undo moving it).
    setShown((last) => (last.edge === next.edge && samePoint(last.from, next.from) && samePoint(last.cursor, next.cursor) ? last : next))
  })

  const nodes = from ? [from] : points
  // The typed length shows where the next point would go: at the cursor, else at the last point.
  const tip = cursor ?? points.at(-1) ?? null
  return (
    <>
      {edge && !from ? <LitEdge edge={edge} /> : <Ghost points={nodes} cursor={cursor} foot={from && edge ? edge.y : active.base} />}
      {tip ? <SizeBox at={tip} y={active.base} /> : null}
    </>
  )
}
