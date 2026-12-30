// The floor tool with an opening in the hand: click to place nodes, close on the first node or Enter. It mirrors
// the floor tool's controller. Mounted only while drawing voids, and per level, so leaving either
// drops a half-drawn shape. v57: a drag is a rectangle, as with a floor. v39 (SPEC v39 rule 10): in Circle shape, a centre and a point on the edge
// make a round void; changing the shape drops a half-drawn one too.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { COLOR_INVALID, COLOR_POP, FLOOR_Y, MIN_SHAPE_NODES } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { distance } from '../../core/geometry'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { useFloorDraft } from '../floors/floorDraft'
import { curvesOnLot, floorOutline } from '../floors/floorOutline'
import { useFloorGeometry } from '../floors/floorGeometry'
import { previewMaterial } from '../floors/materials'
import { rectangle, useRectDrag, type RectDrag } from '../floors/rectDrag'
import { addNode, canClose, closesShape, landNode, refusal, sameSpot } from '../floors/shape'
import { clearSnapMark, useClosingReach, useSnapRadius } from '../snapping'
import { formatMetres, LABEL_LIFT, labelStyle } from '../walls/label'
import { addVoid, circleVoid, GROUND_REFUSAL, MIN_VOID_RADIUS, SMALL_CIRCLE } from './voidEdits'
import { clickSlop, tapAllowed } from '../../core/pointer'

const NODE_RADIUS = 0.12
const CURSOR_RADIUS = 0.07
/** above the floors, so the preview is never hidden under them */
const PREVIEW_Y = FLOOR_Y + 0.004
const DOT_Y = FLOOR_Y + 0.01
/** v57 (SPEC v55 rule 50): the strip's Done, Back and Cancel and Esc go by whether something is begun, as with a floor. */
function useDrawing(drawing: boolean): void {
  useEffect(() => {
    useFloorDraft.setState({ drawing })
    return () => useFloorDraft.setState({ drawing: false })
  }, [drawing])
}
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

function Fill({ nodes, invalid }: { nodes: readonly Vec2[]; invalid: boolean }) {
  const geometry = useFloorGeometry(nodes, PREVIEW_Y)
  return <mesh geometry={geometry} material={previewMaterial(invalid)} raycast={noRaycast} renderOrder={1} />
}

export function VoidTool() {
  const shape = useUI((s) => s.voidShape)
  return shape === 'circle' ? <CircleTool /> : <PointsTool />
}

/**
 * The pointer both shapes draw with: a click on an upper level's floor gives `onPoint` the point snapped as a node
 * is (Ctrl turns object snapping off) and the raw one; on the ground it is refused. Also the snapped cursor, drawn
 * only while the pointer is over the lot. `drag` is given what a press and a move with the button down are at.
 */
function useVoidPointer(onPoint: (snapped: Vec2, raw: Vec2) => void, drag?: Pick<RectDrag, 'down' | 'move'>) {
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)

  const { base } = useActiveLevel()
  const radiusAt = useSnapRadius()
  // Ctrl turns object snapping off; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)
  const snap = (point: Vec2, ctrlKey: boolean) => {
    const y = base + FLOOR_Y
    return landNode({ point, y, levelId: currentLevel().id, radius: radiusAt(point.x, y, point.z), ctrlKey })
  }
  // Leaving the tool (or the level) drops the marker with the half-drawn shape.
  useEffect(() => () => clearSnapMark(), [])

  const pointer = useGroundPointer(base, {
    onDown: (point, event) => {
      if (currentLevel().index > 0) drag?.down(snap(point, event.nativeEvent.ctrlKey), event)
    },
    onMove: (point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
      if (event.buttons & 1) drag?.move(snap(point, event.nativeEvent.ctrlKey), event)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      // The ground has no slab to cut.
      if (currentLevel().index === 0) {
        useUI.getState().toast(GROUND_REFUSAL)
        return
      }
      ctrl.current = event.nativeEvent.ctrlKey
      onPoint(snap(point, event.nativeEvent.ctrlKey), point)
    },
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the dot where the pointer was last seen.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const next = inCanvas && point && currentLevel().index > 0 ? snap(point, ctrl.current) : null
    const last = shown.current
    if (next === null ? last === null : last !== null && sameSpot(last, next)) return
    // Off the lot there is nothing to catch: the marker goes with the cursor.
    if (next === null) clearSnapMark()
    shown.current = next
    setCursor(next)
  })
  return { base, cursor }
}

function PointsTool() {
  const [nodes, setNodes] = useState<readonly Vec2[]>([])
  const cut = (corners: readonly Vec2[]): boolean => {
    if (!canClose(corners)) {
      useUI.getState().toast(refusal(corners))
      return false
    }
    addVoid(currentLevel().id, corners)
    clearSnapMark()
    return true
  }
  const rect = useRectDrag((corners) => {
    if (!sameSpot(corners[0], corners[2])) cut(corners)
  })
  useDrawing(nodes.length > 0 || rect.corners !== null)
  // Closing now would be invalid. Only a shape of three or more nodes can close at all.
  const invalid = nodes.length >= MIN_SHAPE_NODES && !canClose(nodes)

  const close = () => {
    if (cut(nodes)) setNodes([])
  }

  const { base } = useActiveLevel()
  const reachAt = useClosingReach()
  // The raw point decides closing: a click within the radius of the first node closes, snapped or not.
  const { cursor } = useVoidPointer(
    (snapped, point) => {
      const reach = reachAt(nodes[0], base)
      if (closesShape(nodes, point, reach) || closesShape(nodes, snapped, reach)) close()
      else setNodes(addNode(nodes, snapped))
    },
    // Once a corner is set the shape goes on by corners.
    nodes.length === 0 ? rect : undefined,
  )

  // A key the tool has nothing to do with falls through: the handler returns false.
  useToolKey('Escape', () => {
    if (rect.drop()) return true
    if (!nodes.length) return false
    setNodes([])
    clearSnapMark()
    return true
  })
  useToolKey('Enter', () => {
    if (nodes.length < MIN_SHAPE_NODES) return false
    close()
    return true
  })
  useToolKey('Backspace', () => {
    if (!nodes.length) return false
    setNodes(nodes.slice(0, -1))
    return true
  })

  const color = invalid ? COLOR_INVALID : COLOR_POP
  const pulled = rect.corners && rectangle(...rect.corners)
  const outline = pulled ? [...pulled, pulled[0]] : cursor ? [...nodes, cursor] : nodes
  const fill = pulled ? (canClose(pulled) ? pulled : null) : nodes.length >= MIN_SHAPE_NODES ? nodes : null

  return (
    <group position-y={base}>
      {fill ? <Fill nodes={fill} invalid={invalid} /> : null}
      {outline.length >= 2 ? (
        <Line
          points={outline.map(({ x, z }) => [x, PREVIEW_Y, z] as [number, number, number])}
          color={color}
          lineWidth={2}
          raycast={noRaycast}
        />
      ) : null}
      {nodes.map((node, i) => (
        <Dot key={i} at={node} radius={NODE_RADIUS} color={color} />
      ))}
      {cursor && !pulled ? <Dot at={cursor} radius={CURSOR_RADIUS} color={color} /> : null}
      {/* How wide and how deep it is pulled, as with a floor. */}
      {pulled?.slice(1, 3).map((to, i) => (
        <Html key={i} position={[(pulled[i].x + to.x) / 2, FLOOR_Y + LABEL_LIFT, (pulled[i].z + to.z) / 2]} center zIndexRange={[0, 0]} style={labelStyle}>
          {formatMetres(distance(pulled[i], to))}
        </Html>
      ))}
    </group>
  )
}

/** Why the circle can't be cut, or null when it can: too small, or reaching off the lot. */
function circleRefusal(circle: ReturnType<typeof circleVoid>): string | null {
  if (circle.radius < MIN_VOID_RADIUS - 1e-9) return SMALL_CIRCLE
  return curvesOnLot(useHouse.getState().doc, circle) ? null : OFF_LOT
}

/** v39 (SPEC v39 rule 10): the first click sets the centre, the second a point on the edge; one commit "Add void". */
function CircleTool() {
  const [centre, setCentre] = useState<Vec2 | null>(null)
  useDrawing(centre !== null)
  const { base, cursor } = useVoidPointer((snapped) => {
    if (!centre) {
      setCentre(snapped)
      return
    }
    const circle = circleVoid(centre, snapped)
    const refused = circleRefusal(circle)
    // Refused, the centre stays for another try.
    if (refused) {
      useUI.getState().toast(refused)
      return
    }
    addVoid(currentLevel().id, circle.nodes, circle.bulges)
    setCentre(null)
    clearSnapMark()
  })

  const drop = () => {
    if (!centre) return false
    setCentre(null)
    clearSnapMark()
    return true
  }
  // Escape or Backspace drops the centre; with none, the key falls through.
  useToolKey('Escape', drop)
  useToolKey('Backspace', drop)

  // After the first click the circle follows the cursor.
  const circle = centre && cursor && !sameSpot(centre, cursor) ? circleVoid(centre, cursor) : null
  const invalid = circle !== null && circleRefusal(circle) !== null
  const color = invalid ? COLOR_INVALID : COLOR_POP
  const outline = circle ? floorOutline(circle) : null
  return (
    <group position-y={base}>
      {outline ? <Fill nodes={outline} invalid={invalid} /> : null}
      {outline ? (
        <Line
          points={[...outline, outline[0]].map(({ x, z }) => [x, PREVIEW_Y, z] as [number, number, number])}
          color={color}
          lineWidth={2}
          raycast={noRaycast}
        />
      ) : null}
      {centre ? <Dot at={centre} radius={NODE_RADIUS} color={color} /> : null}
      {cursor ? <Dot at={cursor} radius={CURSOR_RADIUS} color={color} /> : null}
    </group>
  )
}
