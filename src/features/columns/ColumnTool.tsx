// The column tool: a translucent ghost follows the pointer at the snapped spot, and a click places a column.
// Mounted only while the tool is active.
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { COLOR_POP } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { putBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Column, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { ColumnGeometry } from './ColumnMeshes'
import { placedColumn, snapColumnPoint, visibleHeight } from './columnRules'
import { DEFAULT_FINISH } from '../../core/finishes'
import { clickSlop, tapAllowed } from '../../core/pointer'

const GHOST_OPACITY = 0.45
const noRaycast = () => null

export function ColumnTool() {
  const cutaway = useUI((s) => s.cutaway)
  const settings = useUI((s) => s.columnSettings)
  // The snapped spot the ghost is drawn at; null while the pointer is off the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)
  // Columns stand on the active level: its floor is the plane the tool works on.
  const active = useActiveLevel()
  const radiusAt = useSnapRadius()
  // Ctrl is read from the last pointer move, for the hover, which runs per frame with no event of its own.
  const ctrlKey = useRef(false)

  const pointer = useGroundPointer(active.base, {
    onMove: (_point, event) => {
      ctrlKey.current = event.nativeEvent.ctrlKey
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const { section, width, height } = useUI.getState().columnSettings
      const id = crypto.randomUUID()
      const levelId = currentLevel().id
      const { doc } = useHouse.getState()
      const at = snapColumnPoint(point, doc, levelId, width, {
        radius: radiusAt(point.x, active.base, point.z),
        y: active.base,
        ctrlKey: event.nativeEvent.ctrlKey,
      })
      const fitted = placedColumn(doc, levelId, at, height)
      useHouse.getState().commit('Place column', (draft) => {
        const column: Column = { id, levelId, at, section, width, height: fitted.height, finish: DEFAULT_FINISH.steel() }
        putBase(column, fitted.base)
        draft.columns[id] = column
      })
      clearSnapMark()
    },
  })

  // The marker goes with the ghost: it clears when the tool is left.
  useEffect(() => () => clearSnapMark(), [])

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the ghost where the pointer was last seen.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    const next =
      inCanvas && point
        ? snapColumnPoint(point, useHouse.getState().doc, currentLevel().id, useUI.getState().columnSettings.width, {
            radius: radiusAt(point.x, active.base, point.z),
            y: active.base,
            ctrlKey: ctrlKey.current,
          })
        : null
    if (next === null) clearSnapMark()
    const last = shown.current
    if (next === null ? last === null : last !== null && last.x === next.x && last.z === next.z) return
    shown.current = next
    setCursor(next)
  })

  if (!cursor) return null
  // The ghost stands where the column would: on the platform under it, as tall as it could be there.
  const fitted = placedColumn(useHouse.getState().doc, active.id, cursor, settings.height)
  const height = visibleHeight(fitted.height, cutaway, true)
  return (
    <mesh position={[cursor.x, active.base + fitted.base + height / 2, cursor.z]} raycast={noRaycast}>
      <ColumnGeometry section={settings.section} width={settings.width} height={height} />
      <meshStandardMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
    </mesh>
  )
}
