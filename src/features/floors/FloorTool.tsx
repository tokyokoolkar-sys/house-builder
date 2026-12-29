// The floor tool: click to place nodes, close on the first node or Enter.
// Mounted only while the tool is active, and per level, so leaving either drops a half-drawn shape.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { COLOR_INVALID, COLOR_POP, FLOOR_Y, GROUND_LEVEL_ID, MIN_SHAPE_NODES } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { distance } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useClosingReach, useSnapRadius } from '../snapping'
import { SizeBox } from '../sizes/SizeBox'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { formatMetres, LABEL_LIFT, labelStyle } from '../walls/label'
import { useFloorDraft } from './floorDraft'
import { useFloorGeometry } from './floorGeometry'
import { previewMaterial } from './materials'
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

function Fill({ nodes, invalid }: { nodes: readonly Vec2[]; invalid: boolean }) {
  const geometry = useFloorGeometry(nodes, PREVIEW_Y)
  return <mesh geometry={geometry} material={previewMaterial(invalid)} raycast={noRaycast} renderOrder={1} />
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
  // v46: every point drawn Smooth.
  const smooth = useUI((s) => s.floorDrawSmooth)
  const [nodes, setNodes] = useState<readonly Vec2[]>([])
  // The snapped cursor, drawn only while the pointer is over the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)

  const { base } = useActiveLevel()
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
  const drawing = nodes.length > 0
  useEffect(() => {
    useFloorDraft.setState({ drawing })
    return () => useFloorDraft.setState({ drawing: false })
  }, [drawing])
  // Closing now would be invalid. Only a shape of three or more nodes can close at all.
  const invalid = nodes.length >= MIN_SHAPE_NODES && closeRefusal(nodes, smooth) !== null

  const close = () => {
    const problem = closeRefusal(nodes, smooth)
    if (problem) {
      useUI.getState().toast(problem)
      return
    }
    const id = crypto.randomUUID()
    const outline = nodes.map(({ x, z }) => ({ x, z }))
    const { floorSettings } = useUI.getState()
    useHouse.getState().commit('Add floor', (draft) => {
      draft.floors[id] = {
        id,
        levelId: currentLevel().id,
        nodes: outline,
        ...(smooth ? { smooth: outline.map(() => true) } : {}),
        finish: DEFAULT_FINISH.floor(material),
        ...structuredClone(floorSettings),
        // v13: only the ground takes a sunken floor; the card may still show one from the ground on another level.
        height: currentLevel().id === GROUND_LEVEL_ID ? floorSettings.height : Math.max(0, floorSettings.height),
      }
    })
    setNodes([])
    clearSnapMark()
  }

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
    onMove: (_point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      ctrl.current = event.nativeEvent.ctrlKey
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
    const next = inCanvas && point ? snap(point, ctrl.current) : null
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
    if (sizeKey('Escape')) return true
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
  const outline = cursor ? [...nodes, cursor] : nodes
  // v46: drawn Smooth, the line is the curve the shape will have, its closing edge left out, and so is the fill.
  const path = smooth ? smoothPath(outline, false) : outline
  const fill = smooth && nodes.length >= MIN_SHAPE_NODES ? floorOutline({ nodes: [...nodes], smooth: nodes.map(() => true) }) : nodes
  // Where the typed size shows: at the cursor, else at the last node.
  const tip = cursor ?? nodes.at(-1) ?? null

  return (
    <group position-y={base}>
      {nodes.length >= MIN_SHAPE_NODES ? <Fill nodes={fill} invalid={invalid} /> : null}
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
      {cursor ? <Dot at={cursor} radius={CURSOR_RADIUS} color={color} /> : null}
      {/* The length of each side drawn, the last one to the cursor (SPEC v14 rule 11). */}
      {outline.slice(1).map((to, i) => {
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
