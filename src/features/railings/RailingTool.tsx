// The railing tool (SPEC v15 rules 6 and 14): click points along an edge; a double-click or Enter finishes, Esc drops the
// points, Backspace takes the last one back. A typed length (Wall's keys) puts the next point that far along from the last,
// towards the cursor. Points snap to what the object snap catches, then to the corners and edges of the level's floors and
// flat roofs. Mounted only while the tool is active.
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { InstancedMesh, MeshStandardMaterial } from 'three'
import { COLOR_POP } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { SizeBox } from '../sizes/SizeBox'
import { useHouse } from '../../core/store'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { useGroundPointer } from '../../scene/groundPointer'
import { railingBoxes } from './railingGeometry'
import { solidOutlines } from './railingBody'
import { railingBaseAt } from './railingPlace'
import { useView } from '../../core/view'
import { solidBodyGeometry } from './solidBodyGeometry'
import { screenBoxes } from './screen/screenFace'
import { finishRailing } from './railingEdit'
import { addPoint, clearPoints, removeLastPoint, useRailingDraft } from './railingDraft'
import { railingSnap } from './railingSnap'
import { groupBySize, groupGeometry, placeInstances, type SizedGroup } from './railingInstances'
import { kindOfLook } from './railingLook'
import { useRailingMode, useRailingSettings } from './railingSettings'
import { RailingEdgeTool } from './RailingEdgeTool'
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
function Ghost({ points, cursor }: { points: readonly Vec2[]; cursor: Vec2 | null }) {
  const { look, height } = useRailingSettings()
  const kind = kindOfLook(look)
  const nodes = cursor ? [...points, cursor] : [...points]
  // v36: a screen's ghost is its face along the line (its pattern comes once it is placed).
  const level = useActiveLevel()
  const base = level.base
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

/** v42 (SPEC v42 R6): the card's mode picks the tool: point by point, or a whole edge with one click. */
export function RailingTool() {
  const mode = useRailingMode((s) => s.mode)
  return mode === 'edge' ? <RailingEdgeTool /> : <PointsTool />
}

function PointsTool() {
  const points = useRailingDraft((s) => s.points)
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const active = useActiveLevel()
  const radiusAt = useSnapRadius()
  // Ctrl turns object snapping off; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)
  const snap = (point: Vec2, ctrlKey: boolean) =>
    railingSnap(point, currentLevel().id, { y: active.base, radius: radiusAt(point.x, active.base, point.z), ctrlKey })

  const pointer = useGroundPointer(active.base, {
    onMove: (_point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      ctrl.current = event.nativeEvent.ctrlKey
      // The second press of a double-click finishes, at the point the first one set. A finger finishes on its
      // double-tap alone (v20 rule 1): its count says nothing of how far apart the two taps were.
      if (fromFinger(event) ? doubleTap(event) : event.nativeEvent.detail >= 2) {
        finishRailing(useRailingDraft.getState().points)
        return
      }
      addPoint(snap(point, event.nativeEvent.ctrlKey))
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
  useEffect(() => {
    return () => {
      clearPoints()
      clearSnapMark()
    }
  }, [])

  // The cursor's spot is read per frame: moves stop at the HUD and off the lot.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const next = inCanvas && point ? snap(point, ctrl.current) : null
    setCursor((last) => (next === null ? (last === null ? last : null) : last && last.x === next.x && last.z === next.z ? last : next))
  })

  // The typed length shows where the next point would go: at the cursor, else at the last point.
  const tip = cursor ?? points.at(-1) ?? null
  return (
    <>
      <Ghost points={points} cursor={cursor} />
      {tip ? <SizeBox at={tip} y={active.base} /> : null}
    </>
  )
}
