// The floor tool (SPEC v57 rule 11): a click in a room gives its floor the finish, over a room below that has none here it lays one that
// follows it, and with "Whole storey" all of them at once: what it takes is lit first. Beside the house, with Ctrl held or By corners a
// click sets a corner, closed on the first or with Enter; a drag is a rectangle, wherever it begins.
// Mounted only while the tool is active, and per level, so leaving either drops a half-drawn shape.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { COLOR_INVALID, COLOR_POP, FLOOR_Y, GROUND_LEVEL_ID, MIN_SHAPE_NODES } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { distance, pointInPolygon } from '../../core/geometry'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useClosingReach, useSnapRadius } from '../snapping'
import { SizeBox } from '../sizes/SizeBox'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { formatMetres, LABEL_LIFT, labelStyle } from '../walls/label'
import { useBar } from '../bar/barState'
import { finishesThatFit } from '../catalog/catalogRules'
import { openAt } from '../follow/roomTargets'
import { useFloorDraft } from './floorDraft'
import { floorPlaces, floorTake, floorTakeAt, layTake, type FloorReach, type FloorTake } from './floorReach'
import { pitsInRoom } from './groundPits'
import { floorLookOf } from './floorSettings'
import { HeldFloor } from './HeldFloor'
import { rectangle, useRectDrag } from './rectDrag'
import { floorChoices } from './roomFloors'
import { addNode, canClose, closesShape, landNode, refusal, sameSpot } from './shape'
import { FLOOR_CROSSES, curvesOnLot, floorOutline, isFloorOutline } from './floorOutline'
import { OFF_LOT } from '../../core/pullEdge'
import { smoothPath } from '../roofs/smoothPoints'
import { clickSlop, tapAllowed } from '../../core/pointer'

const NODE_RADIUS = 0.12
const CURSOR_RADIUS = 0.07
/** above the floors, so the preview is never hidden under them */
const PREVIEW_Y = FLOOR_Y + 0.004
const DOT_Y = FLOOR_Y + 0.01
/** Drawn over the floors, never picked: the ground under it must keep the clicks. */
const noRaycast = () => null

function Dot({ at, radius, color }: { at: Vec2; radius: number; color: string }) {
  return (
    <mesh position={[at.x, DOT_Y, at.z]} rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={2}>
      <circleGeometry args={[radius, 20]} />
      <meshBasicMaterial color={color} depthTest={false} />
    </mesh>
  )
}

const closed = (ring: readonly Vec2[]) => [...ring, ring[0]].map((p): [number, number, number] => [p.x, PREVIEW_Y, p.z])

/** What a floor that is only drawn stands over: only the ground takes a sunken one (v13), and a kept one may come from there. */
const heightHere = (levelId: Id, height: number) => (levelId === GROUND_LEVEL_ID ? height : Math.max(0, height))

/** The rooms or the floors a click would take, each as it would be, with a line round it; red where it cannot. */
function Lit({ doc, levelId, take }: { doc: HouseDoc; levelId: Id; take: FloorTake }) {
  const material = useUI((s) => s.floorMaterial)
  const upstairs = levelId !== GROUND_LEVEL_ID
  const invalid = 'refused' in take
  // What is open there stays open: a stair's hole, an opening, a sunken floor.
  const holesIn = (ring: readonly Vec2[]) => (upstairs ? openAt(doc, levelId).filter((hole) => hole.every((p) => pointInPolygon(p, ring))) : pitsInRoom(doc, ring))
  const shown =
    'made' in take
      ? take.made.floors.map((floor) => ({ key: floor.id, ring: floorOutline(floor), finish: floor.finish, sideFinish: floor.sideFinish }))
      : take.rooms.map((room) => ({ key: room.id, ring: room.polygon, finish: DEFAULT_FINISH.floor(material), sideFinish: undefined }))
  return shown.map(({ key, ring, finish, sideFinish }) => (
    <group key={key}>
      <HeldFloor outline={ring} finish={finish} sideFinish={sideFinish} upstairs={upstairs} holes={holesIn(ring)} invalid={invalid} />
      <Line points={closed(ring)} color={invalid ? COLOR_INVALID : COLOR_POP} lineWidth={2} raycast={noRaycast} />
    </group>
  ))
}

/**
 * v46 (SPEC v46 rule 16): why these points cannot close, drawn Smooth or not; null when they can. Smooth, the curve
 * through them must not cross itself nor leave the lot.
 */
function closeRefusal(nodes: readonly Vec2[], smooth: boolean): string | null {
  if (!smooth) return canClose(nodes) ? null : refusal(nodes)
  const floor = { nodes: [...nodes], smooth: nodes.map(() => true) }
  if (!canClose(nodes) && !isFloorOutline(floor)) return refusal(nodes)
  if (!isFloorOutline(floor)) return FLOOR_CROSSES
  return curvesOnLot(useHouse.getState().doc, floor) ? null : OFF_LOT
}

export function FloorTool() {
  const material = useUI((s) => s.floorMaterial)
  // v46: every point drawn Smooth. v57: as the last floor was made; a ground of Garden's has sharp corners.
  const smooth = useUI((s) => s.floorDrawSmooth && floorLookOf(s) !== null)
  const [nodes, setNodes] = useState<readonly Vec2[]>([])
  // The snapped cursor, drawn only while the pointer is over the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)

  const { base, id: levelId } = useActiveLevel()
  const radiusAt = useSnapRadius()
  const reachAt = useClosingReach()
  // Ctrl turns object snapping off; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)
  const snap = (point: Vec2, ctrlKey: boolean) => {
    const y = base + FLOOR_Y
    return landNode({ point, y, levelId: currentLevel().id, radius: radiusAt(point.x, y, point.z), ctrlKey })
  }
  // Leaving the tool (or the level) drops the marker with the half-drawn shape.
  useEffect(() => () => clearSnapMark(), [])
  // Closing now would be invalid. Only a shape of three or more nodes can close at all.
  const invalid = nodes.length >= MIN_SHAPE_NODES && closeRefusal(nodes, smooth) !== null

  /** False where it cannot be, which it says. */
  const lay = (corners: readonly Vec2[], round: boolean): boolean => {
    const problem = closeRefusal(corners, round)
    if (problem) {
      useUI.getState().toast(problem)
      return false
    }
    const id = crypto.randomUUID()
    const outline = corners.map(({ x, z }) => ({ x, z }))
    const { height, sideFinish } = useUI.getState().floorSettings
    const { sides } = finishesThatFit(useHouse.getState().doc, { sides: sideFinish })
    useHouse.getState().commit('Add floor', (draft) => {
      draft.floors[id] = {
        id,
        levelId: currentLevel().id,
        nodes: outline,
        ...(round ? { smooth: outline.map(() => true) } : {}),
        finish: DEFAULT_FINISH.floor(material),
        sideFinish: structuredClone(sides),
        height: heightHere(currentLevel().id, height),
      }
    })
    clearSnapMark()
    return true
  }
  const close = () => {
    if (lay(nodes, smooth)) setNodes([])
  }
  // A rectangle is one, also when the corners that are clicked are round.
  const rect = useRectDrag((corners) => {
    if (sameSpot(corners[0], corners[2])) return
    lay(corners, false)
  })

  const drawing = nodes.length > 0 || rect.corners !== null
  useEffect(() => {
    useFloorDraft.setState({ drawing })
    return () => useFloorDraft.setState({ drawing: false })
  }, [drawing])

  const doc = useHouse((s) => s.doc)
  const reach = useBar((s) => (s.part === 'floor' ? ((s.choice as FloorReach | null) ?? 'corners') : 'corners'))
  const places = useMemo(() => floorPlaces(doc, levelId), [doc, levelId])
  /** What a click would take, by its name; null: it sets a corner. */
  const [lit, setLit] = useState<string | null>(null)
  const takeAt = (point: Vec2, ctrlKey: boolean) => (nodes.length > 0 || ctrlKey ? null : floorTakeAt(places, point, reach))
  const settings = useUI((s) => s.floorSettings)
  const take = useMemo(() => (lit && !rect.corners ? floorTake(doc, levelId, places, lit, { material, settings }) : null), [lit, rect.corners, doc, levelId, places, material, settings])
  /** whether the click before this one took something: the second of a double-click is then no corner */
  const took = useRef(false)

  // A typed size places the next node from the last one, towards the cursor (SPEC v14 rule 11).
  useTypedSize(nodes.length > 0)
  const placeSized = (length: number) => {
    const last = nodes[nodes.length - 1]
    const at = shortenToLot(useHouse.getState().doc, last, pointAlong(last, cursor ?? last, length))
    if (closesShape(nodes, at, reachAt(nodes[0], base))) close()
    else setNodes(addNode(nodes, at))
    clearTypedSize()
  }

  const pointer = useGroundPointer(base, {
    onDown: (point, event) => {
      if (nodes.length === 0) rect.down(snap(point, event.nativeEvent.ctrlKey), event)
    },
    onMove: (point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
      if (event.buttons & 1) rect.move(snap(point, event.nativeEvent.ctrlKey), event)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      ctrl.current = event.nativeEvent.ctrlKey
      const name = takeAt(point, ctrl.current)
      if (name) {
        took.current = true
        const now = useHouse.getState().doc
        const taken = floorTake(now, levelId, now === doc ? places : floorPlaces(now, levelId), name, floorChoices())
        const refused = taken && layTake(levelId, taken, material)
        if (refused) useUI.getState().toast(refused)
        return
      }
      const second = took.current && event.nativeEvent.detail >= 2
      took.current = false
      if (second) return
      // The raw point decides closing: a click within the radius of the first node closes, snapped or not.
      const snapped = snap(point, event.nativeEvent.ctrlKey)
      const reach = reachAt(nodes[0], base)
      if (closesShape(nodes, point, reach) || closesShape(nodes, snapped, reach)) close()
      else setNodes(addNode(nodes, snapped))
    },
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the dot where the pointer was last seen.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const over = inCanvas && point ? takeAt(point, ctrl.current) : null
    setLit(over)
    const next = inCanvas && point && !over ? snap(point, ctrl.current) : null
    const last = shown.current
    if (next === null ? last === null : last !== null && sameSpot(last, next)) return
    // Off the lot there is nothing to catch: the marker goes with the cursor.
    if (next === null) clearSnapMark()
    shown.current = next
    setCursor(next)
  })

  // A key the tool has nothing to do with falls through: the handler returns false. A typed size is
  // taken first (SPEC v14 rule 11).
  useToolKey('Escape', () => {
    if (rect.drop() || sizeKey('Escape')) return true
    if (!nodes.length) return false
    setNodes([])
    clearSnapMark()
    return true
  })
  useToolKey('Enter', () => {
    const size = currentTypedSize()
    if (size && nodes.length > 0) {
      placeSized(size.a)
      return true
    }
    if (nodes.length < MIN_SHAPE_NODES) return false
    close()
    return true
  })
  useToolKey('Backspace', () => {
    if (sizeKey('Backspace')) return true
    if (!nodes.length) return false
    setNodes(nodes.slice(0, -1))
    return true
  })

  const color = invalid ? COLOR_INVALID : COLOR_POP
  const pulled = rect.corners && rectangle(...rect.corners)
  const outline = pulled ? [...pulled, pulled[0]] : cursor ? [...nodes, cursor] : nodes
  // v46: drawn Smooth, the line is the curve the shape will have, its closing edge left out, and so is the fill.
  const path = smooth && !pulled ? smoothPath(outline, false) : outline
  const fill = pulled ? (canClose(pulled) ? pulled : null) : nodes.length < MIN_SHAPE_NODES ? null : smooth ? floorOutline({ nodes: [...nodes], smooth: nodes.map(() => true) }) : nodes
  // Where the typed size shows: at the cursor, else at the last node.
  const tip = cursor ?? nodes.at(-1) ?? null

  return (
    <group position-y={base}>
      {take ? <Lit doc={doc} levelId={levelId} take={take} /> : null}
      {fill ? <HeldFloor outline={fill} finish={DEFAULT_FINISH.floor(material)} sideFinish={settings.sideFinish} height={heightHere(levelId, settings.height)} upstairs={levelId !== GROUND_LEVEL_ID} invalid={invalid} /> : null}
      {outline.length >= 2 ? (
        <Line
          points={path.map(({ x, z }) => [x, PREVIEW_Y, z] as [number, number, number])}
          color={color}
          lineWidth={2}
          raycast={noRaycast}
        />
      ) : null}
      {nodes.map((node, i) => (
        <Dot key={i} at={node} radius={NODE_RADIUS} color={color} />
      ))}
      {cursor && !pulled ? <Dot at={cursor} radius={CURSOR_RADIUS} color={color} /> : null}
      {/* The length of each side drawn, the last one to the cursor (SPEC v14 rule 11). */}
      {(pulled ? pulled.slice(1, 3) : outline.slice(1)).map((to, i) => {
        const from = outline[i]
        return (
          <Html key={i} position={[(from.x + to.x) / 2, FLOOR_Y + LABEL_LIFT, (from.z + to.z) / 2]} center zIndexRange={[0, 0]} style={labelStyle}>
            {formatMetres(distance(from, to))}
          </Html>
        )
      })}
      {tip ? <SizeBox at={tip} y={FLOOR_Y} /> : null}
    </group>
  )
}
