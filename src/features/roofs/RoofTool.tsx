// The roof tool. Points mode: click to place nodes at the roof's base height; Enter
// or a click on the first node closes the shape. Room mode: click a room to roof it.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { distance } from '../../core/geometry'
import { SizeBox } from '../sizes/SizeBox'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { formatMetres, LABEL_LIFT, labelStyle } from '../walls/label'
import type { RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useClosingReach, useSnapRadius } from '../snapping'
import { useRooms } from '../walls'
import { addNode, closesShape, closingError, onFirstNode, sameSpot, snapInHouse, straight } from './draft'
import { sampleOutline } from './outline'
import { FILL_LIFT } from './roofGeometry'
import { floorRoofOutline, newRoof, roofOutlineOfRoom, roofTargetAt, type NewRoofChoices } from './room'
import { commitLinked, roofForFloor, roofForRoom, type Linked } from './roomRoofs'
import { drawnRoof, smoothPath } from './smoothPoints'
import { useRoofDraft } from './roofDraft'
import { RoofPreview } from './RoofPreview'
import { toolChoices, useToolChoices } from './toolChoices'
import { clickSlop, tapAllowed } from '../../core/pointer'

const NODE_RADIUS = 0.11
const GUIDE_COLOR = '#5c4d3e'
const noRaycast = () => null

/** v46 (SPEC v46 rule 16): the roof tool draws every point Smooth: chosen, and only while its style is flat. */
const drawsSmooth = (): boolean => useUI.getState().roofDrawSmooth && toolChoices().style === 'flat'

/** A new roof from the tool, its points Smooth when `smooth`. */
function drafted(id: string, outline: { nodes: readonly Vec2[]; bulges: readonly number[] }, choices: NewRoofChoices, smooth: boolean): RoofShape {
  const roof = newRoof(id, outline, choices)
  return smooth ? { ...roof, smooth: roof.nodes.map(() => true) } : roof
}

/** Adds the roof as one commit, or says why it cannot. Returns whether it was added. */
function addRoof(label: string, outline: { nodes: readonly Vec2[]; bulges: readonly number[] }, smooth = false): boolean {
  const choices = toolChoices()
  const roof = drafted(crypto.randomUUID(), outline, choices, smooth)
  const problem = closingError(roof.nodes, roof.style, roof.bulges, roof.smooth)
  if (problem) {
    useUI.getState().toast(problem)
    return false
  }
  useHouse.getState().commit(label, (house) => {
    house.roofs[roof.id] = roof
  })
  return true
}

/** Closes the drafted outline into a roof. */
function closeDraft(): void {
  const { nodes, setNodes } = useRoofDraft.getState()
  clearSnapMark()
  if (addRoof('Add roof', { nodes, bulges: straight(nodes) }, drawsSmooth())) setNodes([])
}

function PointsTool() {
  const nodes = useRoofDraft((s) => s.nodes)
  const cursor = useRoofDraft((s) => s.cursor)
  const choices = useToolChoices()
  const smooth = useUI((s) => s.roofDrawSmooth) && choices.style === 'flat'
  const active = useActiveLevel()
  const top = active.base + active.height
  const height = top + choices.baseOffset
  const radiusAt = useSnapRadius()
  const reachAt = useClosingReach()
  // The point the pointer lands on, snapped to objects first (SPEC v11 rule 1), on the plane the roof's base is on.
  const snapAt = (point: Vec2, event: { nativeEvent: { ctrlKey: boolean } }): Vec2 =>
    snapInHouse(point, useHouse.getState().doc, currentLevel().id, {
      radius: radiusAt(point.x, height, point.z),
      ctrlKey: event.nativeEvent.ctrlKey,
      y: height,
    })

  // A typed size places the next corner from the last, towards the cursor (SPEC v14 rule 11).
  useTypedSize(nodes.length > 0)
  const placeSized = (length: number) => {
    const draft = useRoofDraft.getState()
    const last = draft.nodes[draft.nodes.length - 1]
    const at = shortenToLot(useHouse.getState().doc, last, pointAlong(last, draft.cursor ?? last, length))
    const reach = reachAt(draft.nodes[0], height)
    if (closesShape(draft.nodes, at, reach)) closeDraft()
    else if (!onFirstNode(draft.nodes, at, reach)) draft.setNodes(addNode(draft.nodes, at))
    clearTypedSize()
  }

  useGroundPointer(height, {
    onMove: (point, event) => {
      // Only a change of snapped spot is worth a render; the pointer moves far more often than that.
      const next = snapAt(point, event)
      const { cursor: current, setCursor } = useRoofDraft.getState()
      if (!current || !sameSpot(current, next)) setCursor(next)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const draft = useRoofDraft.getState()
      // Judged after snapping, so a click near the first node closes it the way the grid would place it.
      const snapped = snapAt(point, event)
      const reach = reachAt(draft.nodes[0], height)
      if (closesShape(draft.nodes, snapped, reach)) return closeDraft()
      if (onFirstNode(draft.nodes, snapped, reach)) return
      draft.setNodes(addNode(draft.nodes, snapped))
    },
  })

  useToolKey('Escape', () => {
    if (sizeKey('Escape')) return true
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes([])
    clearSnapMark()
    return true
  })
  useToolKey('Enter', () => {
    const draft = useRoofDraft.getState()
    const size = currentTypedSize()
    if (size && draft.nodes.length > 0) {
      placeSized(size.a)
      return true
    }
    if (draft.nodes.length < 3) return false
    closeDraft()
    return true
  })
  useToolKey('Backspace', () => {
    if (sizeKey('Backspace')) return true
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes(current.slice(0, -1))
    return true
  })

  useEffect(
    () => () => {
      useRoofDraft.getState().setNodes([])
      useRoofDraft.getState().setCursor(null)
      clearSnapMark()
    },
    [],
  )

  const preview = useMemo(
    () => (nodes.length >= 3 ? drafted('preview', { nodes, bulges: straight(nodes) }, choices, smooth) : null),
    [nodes, choices, smooth],
  )
  // Closing now would be invalid: everything turns red, as the floor tool does.
  const invalid = preview !== null && closingError(preview.nodes, preview.style, preview.bulges, preview.smooth) !== null
  const colour = invalid ? COLOR_INVALID : COLOR_POP

  // The rubber band runs from the last node to the cursor; guides drop from each point to the ground.
  // Line points are memoised: drei rebuilds a line's geometry whenever its points array changes.
  const points = useMemo(() => (cursor ? [...nodes, cursor] : nodes), [nodes, cursor])
  // v46: drawn Smooth, the line is the curve the roof will have, its closing edge left out.
  const path = useMemo(() => (smooth ? smoothPath(points, false) : points).map((p): [number, number, number] => [p.x, height, p.z]), [points, height, smooth])
  const guides = useMemo(
    () => points.map((p): [number, number, number][] => [[p.x, 0, p.z], [p.x, height, p.z]]),
    [points, height],
  )
  // The typed size shows at the cursor, else at the last corner; each side has its length (SPEC v14 rule 11).
  const tip = cursor ?? nodes.at(-1) ?? null
  return (
    <group>
      {points.slice(1).map((to, i) => {
        const from = points[i]
        return (
          <Html key={i} position={[(from.x + to.x) / 2, height + LABEL_LIFT, (from.z + to.z) / 2]} center zIndexRange={[0, 0]} style={labelStyle}>
            {formatMetres(distance(from, to))}
          </Html>
        )
      })}
      {tip ? <SizeBox at={tip} y={height} /> : null}
      {preview ? <RoofPreview roof={drawnRoof(preview)} invalid={invalid} top={top} /> : null}
      {path.length > 1 ? <Line points={path} color={colour} lineWidth={2} raycast={noRaycast} /> : null}
      {guides.map((guide, i) => (
        <Line key={i} points={guide} color={GUIDE_COLOR} lineWidth={1} transparent opacity={0.35} raycast={noRaycast} />
      ))}
      {nodes.map((p, i) => (
        <mesh key={i} position={[p.x, height, p.z]} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} />
        </mesh>
      ))}
      {cursor ? (
        <mesh position={[cursor.x, height, cursor.z]} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.6} />
        </mesh>
      ) : null}
    </group>
  )
}

/**
 * The roof a click would make, on the active level's top at `top`: as the commit will leave it, linked (v49), or the
 * plain outline in red where the click is refused (a style that does not fit, a room already roofed).
 */
function RoomPreview({ roof, invalid, top }: { roof: RoofShape; invalid: boolean; top: number }) {
  const path = useMemo(() => {
    const ring = sampleOutline(roof.nodes, roof.bulges)
    // Lifted like the fill, so the line does not flicker along the wall tops.
    return [...ring, ring[0]].map((p): [number, number, number] => [p.x, top + roof.baseOffset + FILL_LIFT, p.z])
  }, [roof, top])
  return (
    <group>
      <RoofPreview roof={roof} invalid={invalid} top={top} />
      <Line points={path} color={invalid ? COLOR_INVALID : COLOR_POP} lineWidth={2} raycast={noRaycast} />
    </group>
  )
}

function RoomTool() {
  const active = useActiveLevel()
  const top = active.base + active.height
  const rooms = useRooms(active.id)
  // v42 (SPEC v42 R7): a floor or platform of the level that no room holds is roofed by its own outline.
  const allFloors = useHouse((s) => s.doc.floors)
  const floors = useMemo(() => Object.values(allFloors).filter((f) => f.levelId === active.id), [allFloors, active.id])
  const [hovered, setHovered] = useState<string | null>(null)

  // Rooms are picked on the plane of the active level's top, whatever the roof's base offset (inside their walls' tops);
  // v42 (R7): a floor on its own plane, the level's floor, where it is seen (a balcony has no walls to show its top).
  const onFloor = useGroundPointer(active.base)
  const targetAt = (atTop: Vec2 | null) => {
    const room = atTop ? roofTargetAt(atTop, rooms, []) : null
    // On the floor's plane a room still wins where it holds the point: a floor inside a room is the room's.
    return room ?? (onFloor.current ? roofTargetAt(onFloor.current, rooms, floors) : null)
  }
  // v49 (round 2 Q1, round 3 Q1-Q2): a click links the roof to its room, or a drawn floor's to the floor (Floor -> Roof).
  const linkedAt = (key: string): Linked | string | null => {
    const doc = useHouse.getState().doc
    const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
    const room = kind === 'room' ? rooms.find((r) => r.id === id) : undefined
    const floor = kind === 'floor' ? floors.find((f) => f.id === id) : undefined
    return room ? roofForRoom(doc, room, toolChoices()) : floor ? roofForFloor(doc, floor, toolChoices()) : null
  }
  const pointer = useGroundPointer(top, {
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const target = targetAt(point)
      const made = target ? linkedAt(target.key) : null
      if (typeof made === 'string') useUI.getState().toast(made)
      else if (made && target) commitLinked(target.key.startsWith('floor:') ? 'Roof floor' : 'Roof room', made)
    },
  })
  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the room lit after the pointer had gone.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    setHovered((inCanvas ? targetAt(point)?.key : null) ?? null)
  })

  // The hovered key picks the same target the click would, so the preview keeps one outline while the pointer stays on it;
  // it shows what that click would commit, worked out again only when the target, the house or the choices change.
  const choices = useToolChoices()
  const doc = useHouse((s) => s.doc)
  const preview = useMemo(() => {
    if (!hovered) return null
    const [kind, id] = [hovered.slice(0, hovered.indexOf(':')), hovered.slice(hovered.indexOf(':') + 1)]
    const room = kind === 'room' ? rooms.find((r) => r.id === id) : undefined
    const floor = kind === 'floor' ? floors.find((f) => f.id === id) : undefined
    const made = room ? roofForRoom(doc, room, choices) : floor ? roofForFloor(doc, floor, choices) : null
    if (made && typeof made !== 'string') return { roof: made.roofs[0], invalid: false }
    const outline = room ? roofOutlineOfRoom(room.outline) : floor ? floorRoofOutline(floor) : null
    return outline ? { roof: newRoof('preview', outline, choices), invalid: true } : null
  }, [hovered, rooms, floors, doc, choices])
  return preview ? <RoomPreview roof={preview.roof} invalid={preview.invalid} top={top} /> : null
}

/** Mounted only while the roof tool is active, so a tool change drops the draft. */
export function RoofTool() {
  const mode = useRoofDraft((s) => s.mode)
  useToolKey('R', () => {
    useUI.getState().toggleRoofRidge()
    return true
  })
  return mode === 'room' ? <RoomTool /> : <PointsTool />
}
