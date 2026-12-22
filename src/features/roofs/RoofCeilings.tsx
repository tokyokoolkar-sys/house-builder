// A pitched roof's flat ceiling: each room under it that lies wholly inside its outline gets a ceiling at the walls'
// top (SPEC v17 rule 5). Drawn like the rooms' own ceilings, with the roof's finish, and hidden with its roof.
import { useMemo, useEffect } from 'react'
import { Matrix4, Mesh, type BufferGeometry } from 'three'
import { levelTop, useLevelPlace } from '../../core/levels'
import { DEFAULT_CEILING_FINISH } from '../../core/finishEdit'
import { useView } from '../../core/view'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { CEILING_REST, ceilingGeometry, ceilingSolid } from '../floors/ceilingGeometry'
import { slabEdgeFor } from '../floors/materials'
import { flatCeilingRooms, ROOF_CEILING_DROP } from './roofCeiling'
import { useCutGeometry } from '../shapes/cut/useCut'
import type { Room } from '../walls'

const noRaycast = () => null

function RoomRoofCeiling({ room, roof, y }: { room: Room; roof: RoofShape; y: number }) {
  const painting = useUI((s) => s.tool === 'paint' || s.tool === 'measure')
  const geometry = useMemo<BufferGeometry>(() => ceilingGeometry(room.polygon, []), [room.polygon])
  useEffect(() => () => geometry.dispose(), [geometry])
  // v50 (SPEC v50 rule 13): opened by a cut in the roof that was pushed on through it, and by no other.
  const solid = useMemo(() => ceilingSolid(room.polygon, []), [room.polygon])
  useEffect(() => () => solid.dispose(), [solid])
  const shown = useCutGeometry(`roof ceiling:${JSON.stringify(room.polygon)}`, solid, new Matrix4().makeTranslation(0, y, 0), {
    faceGroup: () => CEILING_REST,
    hiddenGroup: CEILING_REST,
    uncut: geometry,
    throughCeiling: true,
  })
  return (
    <mesh
      geometry={shown}
      material={slabEdgeFor(roof.ceilingFinish ?? DEFAULT_CEILING_FINISH)}
      position-y={y}
      receiveShadow
      // Measure reads it; the brush paints the card's finish, not the ceiling by itself (SPEC v17 rule 5 notes).
      raycast={painting ? Mesh.prototype.raycast : noRaycast}
    />
  )
}

function FlatCeiling({ roof }: { roof: RoofShape }) {
  const place = useLevelPlace(roof.levelId)
  const hidden = useIsHidden('roof', roof)
  const plan = useUI((s) => s.cameraMode === 'plan')
  const doc = useView((v) => v)
  const rooms = useMemo(() => flatCeilingRooms(doc, roof), [doc, roof])
  if (place.relation === 'above' || hidden || plan || rooms.length === 0) return null
  const y = levelTop(doc, roof.levelId) - ROOF_CEILING_DROP
  return rooms.map((room) => <RoomRoofCeiling key={room.id} room={room} roof={roof} y={y} />)
}

export function RoofCeilings() {
  const roofs = useView((v) => v.roofs)
  return Object.values(roofs).map((roof) => (roof.ceiling === 'flat' ? <FlatCeiling key={roof.id} roof={roof} /> : null))
}
