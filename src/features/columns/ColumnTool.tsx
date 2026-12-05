// The column tool: a translucent ghost follows the pointer at the snapped spot, and a click places a column.
// Mounted only while the tool is active.
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { COLOR_POP } from '../../core/constants'
import { currentLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { ColumnGeometry } from './ColumnMeshes'
import { snapColumnPoint, visibleHeight } from './columnRules'

/** A left click that travelled further than this was a camera drag, not a placement. */
const CLICK_SLOP_PX = 4
const GHOST_OPACITY = 0.45
const noRaycast = () => null

export function ColumnTool() {
  const cutaway = useUI((s) => s.cutaway)
  const settings = useUI((s) => s.columnSettings)
  // The snapped spot the ghost is drawn at; null while the pointer is off the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)

  const pointer = useGroundPointer(0, {
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      const { section, width, height } = useUI.getState().columnSettings
      const id = crypto.randomUUID()
      const at = snapColumnPoint(point, useHouse.getState().doc)
      useHouse.getState().commit('Place column', (draft) => {
        draft.columns[id] = { id, levelId: currentLevel().id, at, section, width, height }
      })
    },
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the ghost where the pointer was last seen.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const next = inCanvas && point ? snapColumnPoint(point, useHouse.getState().doc) : null
    const last = shown.current
    if (next === null ? last === null : last !== null && last.x === next.x && last.z === next.z) return
    shown.current = next
    setCursor(next)
  })

  if (!cursor) return null
  const height = visibleHeight(settings.height, cutaway)
  return (
    <mesh position={[cursor.x, height / 2, cursor.z]} raycast={noRaycast}>
      <ColumnGeometry section={settings.section} width={settings.width} height={height} />
      <meshStandardMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
    </mesh>
  )
}
