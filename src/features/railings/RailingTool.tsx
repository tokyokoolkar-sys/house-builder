// The railing tool (SPEC v15 rule 6): click points along an edge; a double-click or Enter finishes, Esc drops the points,
// Backspace takes the last one back. Points snap to the corners and edges of the level's floors and flat roofs.
// Mounted only while the tool is active.
import { useFrame } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { COLOR_POP } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { railingBoxes } from './railingGeometry'
import { snapRailingPoint } from './railingPlace'
import { finishRailing } from './railingEdit'
import { addPoint, clearPoints, removeLastPoint, useRailingDraft } from './railingDraft'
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
  // Ctrl is read from the last pointer move, as the column tool reads it.
  const pointer = useGroundPointer(active.base, {
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      const levelId = currentLevel().id
      // The second press of a double-click finishes, at the point the first one set.
      if (event.nativeEvent.detail >= 2) {
        finishRailing(useRailingDraft.getState().points)
        return
      }
      addPoint(snapRailingPoint(point, useHouse.getState().doc, levelId))
    },
  })

  useToolKey('Enter', () => {
    if (useRailingDraft.getState().points.length === 0) return false
    finishRailing(useRailingDraft.getState().points)
    return true
  })
  useToolKey('Escape', () => {
    if (useRailingDraft.getState().points.length === 0) return false
    clearPoints()
    return true
  })
  useToolKey('Backspace', () => {
    if (useRailingDraft.getState().points.length === 0) return false
    removeLastPoint()
    return true
  })
  useEffect(() => () => clearPoints(), [])

  // The cursor's spot is read per frame: moves stop at the HUD and off the lot.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const next = inCanvas && point ? snapRailingPoint(point, useHouse.getState().doc, currentLevel().id) : null
    setCursor((last) => (next === null ? (last === null ? last : null) : last && last.x === next.x && last.z === next.z ? last : next))
  })

  return <Ghost points={points} cursor={cursor} />
}
