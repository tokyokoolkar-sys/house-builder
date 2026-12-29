// The column tool: the column a click places follows the pointer at the snapped spot, see-through, and a click places it.
// Mounted only while the tool is active. v57: it is drawn from its own data, and not over the one just placed until the pointer has left that.
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { bottomOf, currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Id, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { sayCapOnce } from '../catalog/capSaid'
import { surfaceMaterial } from '../finishes/materials'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { ColumnGeometry } from './ColumnMeshes'
import { columnToPlace, snapColumnPoint, visibleHeight } from './columnRules'
import { clickSlop, tapAllowed } from '../../core/pointer'

const GHOST_OPACITY = 0.7
const noRaycast = () => null

export function ColumnTool() {
  const cutaway = useUI((s) => s.cutaway)
  const settings = useUI((s) => s.columnSettings)
  // The snapped spot the ghost is drawn at; null while the pointer is off the lot.
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const shown = useRef<Vec2 | null>(null)
  /** the one just placed, while the pointer is still at it */
  const placed = useRef<Id | null>(null)
  /** Whether a column there would stand in the one just placed; once it would not, that one is as any other. */
  const atPlaced = (spot: Vec2) => {
    const column = placed.current === null ? undefined : useHouse.getState().doc.columns[placed.current]
    if (column && Math.hypot(spot.x - column.at.x, spot.z - column.at.z) < column.width) return true
    placed.current = null
    return false
  }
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
      const { columnSettings } = useUI.getState()
      const id = crypto.randomUUID()
      const levelId = currentLevel().id
      const { doc } = useHouse.getState()
      const at = snapColumnPoint(point, doc, levelId, columnSettings.width, {
        radius: radiusAt(point.x, active.base, point.z),
        y: active.base,
        ctrlKey: event.nativeEvent.ctrlKey,
      })
      // The second click of a double one: the first has placed it.
      if (atPlaced(at)) return
      const column = columnToPlace(doc, levelId, at, columnSettings, id)
      useHouse.getState().commit('Place column', (draft) => void (draft.columns[id] = column))
      placed.current = id
      if (columnSettings.finish.texture && !column.finish.texture) sayCapOnce()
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
    const spot =
      inCanvas && point
        ? snapColumnPoint(point, useHouse.getState().doc, currentLevel().id, useUI.getState().columnSettings.width, {
            radius: radiusAt(point.x, active.base, point.z),
            y: active.base,
            ctrlKey: ctrlKey.current,
          })
        : null
    const next = spot && !atPlaced(spot) ? spot : null
    if (next === null) clearSnapMark()
    const last = shown.current
    if (next === null ? last === null : last !== null && last.x === next.x && last.z === next.z) return
    shown.current = next
    setCursor(next)
  })

  if (!cursor) return null
  // The ghost stands where the column would: on the platform under it, as tall as it could be there.
  const column = columnToPlace(useHouse.getState().doc, active.id, cursor, settings, 'ghost')
  const height = visibleHeight(column.height, cutaway, true)
  return (
    <mesh
      name="column-ghost"
      position={[cursor.x, active.base + bottomOf(column) + height / 2, cursor.z]}
      material={surfaceMaterial('trim', column.finish, { opacity: GHOST_OPACITY })}
      raycast={noRaycast}
    >
      <ColumnGeometry section={column.section} width={column.width} height={height} />
    </mesh>
  )
}
