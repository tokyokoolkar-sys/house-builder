// The railing tool (SPEC v15 rules 6 and 14): click points along an edge; a double-click or Enter finishes, Esc drops the
// points, Backspace takes the last one back. A typed length (Wall's keys) puts the next point that far along from the last,
// towards the cursor. Points snap to what the object snap catches, then to the corners and edges of the level's floors and
// flat roofs. Mounted only while the tool is active.
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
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
import { finishRailing } from './railingEdit'
import { addPoint, clearPoints, removeLastPoint, useRailingDraft } from './railingDraft'
import { railingSnap } from './railingSnap'
import { useRailingSettings } from './railingSettings'

/** A left click that travelled further than this was a camera drag, not a point. */
const CLICK_SLOP_PX = 4
const GHOST_OPACITY = 0.6
const noRaycast = () => null

/** The points plus the pointer's spot, drawn as the railing would be. */
function Ghost({ points, cursor }: { points: readonly Vec2[]; cursor: Vec2 | null }) {
  const { kind, height } = useRailingSettings()
  const nodes = cursor ? [...points, cursor] : [...points]
  const boxes = nodes.length >= 2 ? railingBoxes({ nodes, kind, height }) : []
  const base = useActiveLevel().base
  return (
    <group>
      {points.map((p, i) => (
        <mesh key={i} position={[p.x, base + height, p.z]} raycast={noRaycast}>
          <boxGeometry args={[0.08, 0.08, 0.08]} />
          <meshStandardMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
        </mesh>
      ))}
      {boxes.map((b, i) => (
        <mesh key={i} position={[b.x, base + b.y, b.z]} rotation-y={b.yaw} raycast={noRaycast}>
          <boxGeometry args={[b.length, b.height, b.thickness]} />
          <meshStandardMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

export function RailingTool() {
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
      if (event.delta > CLICK_SLOP_PX) return
      ctrl.current = event.nativeEvent.ctrlKey
      // The second press of a double-click finishes, at the point the first one set.
      if (event.nativeEvent.detail >= 2) {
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
