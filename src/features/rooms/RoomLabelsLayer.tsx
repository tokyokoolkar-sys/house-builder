// v22 (SPEC v22 N2): each room of the active level shows its name over its area, in Plan only. DOM text (drei Html),
// so the canvas draws exactly what it drew before.
import { Html } from '@react-three/drei'
import { useMemo } from 'react'
import { FLOOR_Y } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { useRooms } from '../walls/useRooms'
import type { Room } from '../walls/rooms'
import { PLAN_TEXT } from './planText'
import { areaText, roomArea } from './roomArea'
import { labelFor, labelPoint } from './roomLabels'

const STYLE = { ...PLAN_TEXT, transform: 'translate(-50%, -50%)' }

interface Shown {
  id: string
  at: [number, number, number]
  name?: string
  area: string
}

function shownRooms(doc: HouseDoc, levelId: Id, rooms: readonly Room[]): Shown[] {
  return rooms.map((room) => {
    const label = labelFor(doc, levelId, room)
    const at = labelPoint(room, rooms, label)
    const walls = room.wallIds.flatMap((id) => (Object.hasOwn(doc.walls, id) ? [doc.walls[id]] : []))
    return { id: room.id, at: [at.x, FLOOR_Y, at.z], name: label?.name, area: areaText(roomArea(room, walls)) }
  })
}

function RoomLabels() {
  const { id, base } = useActiveLevel()
  const rooms = useRooms(id)
  const doc = useHouse((s) => s.doc)
  const shown = useMemo(() => shownRooms(doc, id, rooms), [doc, id, rooms])
  return (
    <group position-y={base}>
      {shown.map((room) => (
        <Html key={room.id} position={room.at} style={STYLE} zIndexRange={[0, 0]}>
          {room.name ? <div>{room.name}</div> : null}
          <div>{room.area}</div>
        </Html>
      ))}
    </group>
  )
}

export function RoomLabelsLayer() {
  const plan = useUI((s) => s.cameraMode === 'plan')
  return plan ? <RoomLabels /> : null
}
