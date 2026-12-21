// v49 (round 2 Q3): the floor tool's Room mode. The rooms of the level directly below show faintly on this level's
// floor; the one under the pointer shows the floor a click makes there (red where the click is refused), and a click
// makes it, linked to that room. Mounted only while the mode is on, and per level.
import { useFrame } from '@react-three/fiber'
import { useMemo, useState } from 'react'
import { COLOR_INVALID, COLOR_POP, FLOOR_Y } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { Line } from '../../scene/lines/Line'
import { clickSlop, tapAllowed } from '../../core/pointer'
import { roomAt } from '../roofs/room'
import type { Room } from '../walls/rooms'
import { useRooms } from '../walls/useRooms'
import { floorOutline } from './floorOutline'
import { useFloorGeometry } from './floorGeometry'
import { faintMaterial, previewMaterial } from './materials'
import { commitFloorLinks, floorChoices, floorForRoom, levelUnder } from './roomFloors'

/** above the floors, so the outlines and the preview are never hidden under them */
const PREVIEW_Y = FLOOR_Y + 0.004
const LINE_Y = FLOOR_Y + 0.006
/** the rooms below, drawn faintly: present, not competing with what this level holds */
const FAINT = 0.6
const noRaycast = () => null
const NONE: readonly Room[] = []

function Fill({ nodes, invalid, faint = false }: { nodes: readonly Vec2[]; invalid: boolean; faint?: boolean }) {
  const geometry = useFloorGeometry(nodes, PREVIEW_Y)
  return <mesh geometry={geometry} material={faint ? faintMaterial : previewMaterial(invalid)} raycast={noRaycast} renderOrder={1} />
}

const closed = (ring: readonly Vec2[]): [number, number, number][] => [...ring, ring[0]].map((p) => [p.x, LINE_Y, p.z])

export function RoomFloorTool() {
  const { id: levelId, base } = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const below = useMemo(() => levelUnder(doc, levelId), [doc, levelId])
  const rooms = useRooms(typeof below === 'string' ? levelId : below.id)
  const shown = typeof below === 'string' ? NONE : rooms
  const [hovered, setHovered] = useState<string | null>(null)

  const pointer = useGroundPointer(base, {
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const room = roomAt(point, shown)
      if (!room) return
      const made = floorForRoom(useHouse.getState().doc, levelId, room, floorChoices())
      if (typeof made === 'string') useUI.getState().toast(made)
      else commitFloorLinks('Floor over room', made)
    },
  })
  // Read per frame, as the roof tool's Room mode: moves stop at the HUD and off the lot.
  useFrame(() => {
    const point = pointer.current
    const inCanvas = useUI.getState().pointerWorld !== null
    setHovered((inCanvas && point ? roomAt(point, shown)?.id : null) ?? null)
  })

  // What the click on the hovered room would commit, worked out again only when the room, the house or the choices change.
  const material = useUI((s) => s.floorMaterial)
  const settings = useUI((s) => s.floorSettings)
  const preview = useMemo(() => {
    const room = shown.find((one) => one.id === hovered)
    if (!room) return null
    const made = floorForRoom(doc, levelId, room, { material, settings })
    return typeof made === 'string' ? { nodes: room.polygon, invalid: true } : { nodes: floorOutline(made.floors[0]), invalid: false }
  }, [hovered, shown, doc, levelId, material, settings])

  return (
    <group position-y={base}>
      {shown.map((room) => (
        <group key={room.id}>
          {room.id === hovered ? null : <Fill nodes={room.polygon} invalid={false} faint />}
          <Line points={closed(room.polygon)} color={COLOR_POP} lineWidth={1.5} transparent opacity={FAINT} raycast={noRaycast} />
        </group>
      ))}
      {preview ? (
        <>
          <Fill nodes={preview.nodes} invalid={preview.invalid} />
          <Line points={closed(preview.nodes)} color={preview.invalid ? COLOR_INVALID : COLOR_POP} lineWidth={2} raycast={noRaycast} />
        </>
      ) : null}
    </group>
  )
}
