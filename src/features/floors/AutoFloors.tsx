// Floors and ceilings for every room the walls enclose: flat on the ground, slabs on the levels
// above, a ceiling under each slab. Derived, never stored; each room wears the finishes pinned in it
// (oak and chalk when none). Under the select tool a click selects the room (v6).
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { Matrix4, Mesh, type BufferGeometry } from 'three'
import { useShallow } from 'zustand/react/shallow'
import { AUTO_FLOOR_Y, GROUND_LEVEL_ID, SLAB_THICKNESS } from '../../core/constants'
import { hasLevelAbove, levelTop, useLevelPlace } from '../../core/levels'
import { sameValue } from '../../core/sameValue'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { useRoomEdge, useRoomLook } from '../finishes/roomFinishes'
import { selectRoomAt } from '../rooms/roomFinish'
import { useCutSheet } from '../shapes/cut/targets'
import { useCutGeometry } from '../shapes/cut/useCut'
import { FLOOR_SKIN } from '../shapes/cut/cutters'
import type { ThroughWindow } from '../openings/throughWindows'
import { useRooms, type Room } from '../walls'
import { CEILING_REST, CEILING_SOLID_THICKNESS, ceilingGeometry, ceilingSolid, holedFloorGeometry } from './ceilingGeometry'
import { heldAt } from './besideWindows'
import { pitsInRoom } from './groundPits'
import { useFloorGeometry, useSlabHoles } from './floorGeometry'
import { floorMaterial, slabEdgeFor } from './materials'
import { roomFloorHeights } from './platformGeometry'
import { levelSlabOutlines, roomSlabCuts, windowCuts } from './fit'
import { HoledSlab } from './SlabMesh'
import { pickData } from '../../core/pick'
import { useGridFloor } from '../../scene/gridFloors'
import { clickSlop } from '../../core/pointer'

const noRaycast = () => null

/** Each room's floor height above its level's floor: an inner room's a hair over the outer one's (roomFloorHeights). */
function useNestedHeights(rooms: readonly Room[]): Map<string, number> {
  return useMemo(() => roomFloorHeights(rooms), [rooms])
}

interface RoomPick {
  onClick?: (event: ThreeEvent<MouseEvent>) => void
  raycast: Mesh['raycast']
}

/**
 * Under the select tool a room's floor selects the room of its level under the click; under the
 * other tools it stays silent, so the press reaches the ground. Drawn floors lie above and win.
 */
function useRoomPick(levelId: Id): RoomPick {
  const selecting = useUI((s) => s.tool === 'select')
  const painting = useUI((s) => s.tool === 'paint')
  // The measure tool reads its own rays against the floor (SPEC v14 rule 12); a click still selects only under select.
  const measuring = useUI((s) => s.tool === 'measure')
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    selectRoomAt(useHouse.getState().doc, levelId, { x: event.point.x, z: event.point.z })
  }
  // Always passed, so that an inert floor can become pickable again.
  return { onClick: selecting ? select : undefined, raycast: selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast }
}

const NO_PITS: Vec2[][] = []

function RoomFloor({ room, y }: { room: Room; y: number }) {
  const plain = useFloorGeometry(room.polygon, y)
  // v13: a floor sunk into the ground opens a hole of its outline in the room's floor; with none, the floor is as before.
  // v57: asked as text, so that a change that leaves them as they were does not draw the floors of the whole storey again.
  const pitKey = useHouse((s) => {
    const found = pitsInRoom(s.doc, room.polygon)
    return found.length ? JSON.stringify(found) : ''
  })
  const pits = useMemo(() => (pitKey ? (JSON.parse(pitKey) as Vec2[][]) : NO_PITS), [pitKey])
  const holed = useMemo(() => (pits.length > 0 ? holedFloorGeometry(room.polygon, pits, y) : null), [pits, room.polygon, y])
  useEffect(() => () => holed?.dispose(), [holed])
  const geometry = holed ?? plain
  // A cut shape makes a pit in it (SPEC v10 Q22); the room is still a room, which only the walls decide. The sunken
  // floors' holes stay open in what it carves.
  const shown = useCutSheet(`room:${room.id}`, room.polygon, y, geometry, 0, pits)
  const pick = useRoomPick(GROUND_LEVEL_ID)
  const { floor } = useRoomLook(GROUND_LEVEL_ID, room)
  useGridFloor(`room:${GROUND_LEVEL_ID}:${room.id}`, { levelId: GROUND_LEVEL_ID, outline: room.polygon, holes: pits, top: y, finish: floor })
  const tag = pickData({ room: { levelId: GROUND_LEVEL_ID, id: room.id }, part: 'floor' })
  return <mesh geometry={shown} material={floorMaterial(floor)} receiveShadow userData={tag} {...pick} />
}

/** v56 (SPEC v56 rule 6): the openings a level's floors stop at (heldAt), the same array while they are the same. */
function useWindowsThrough(levelId: Id): ThroughWindow[] {
  const key = useHouse((s) => {
    const through = heldAt(s.doc, levelId).windows
    return through.length ? JSON.stringify(through.map(({ body }) => ({ body }))) : ''
  })
  return useMemo(() => (key ? (JSON.parse(key) as ThroughWindow[]) : []), [key])
}

interface RoomSlabProps {
  levelId: Id
  /** the level's floor, where the slabs' group stands */
  base: number
  room: Room
  /** v42 (SPEC v42 rule F3): where the level's other rooms' slabs stand instead */
  cuts: Vec2[][]
  top: number
  /** the room's slab outline (slabOutline) */
  outline: Vec2[]
}

function RoomSlab({ levelId, base, room, cuts, top, outline }: RoomSlabProps) {
  const pick = useRoomPick(levelId)
  const { floor } = useRoomLook(levelId, room)
  // Its own edge finish, its level's, else the ceiling colour of the room below (v56: but for the walls standing on it).
  const { finish, painted } = useRoomEdge(levelId, room)
  useGridFloor(`room:${levelId}:${room.id}`, { levelId, outline, holes: cuts, top, finish: floor })
  return (
    <HoledSlab
      outline={outline}
      cuts={cuts}
      voids
      top={top}
      base={base}
      levelId={levelId}
      material={floor}
      edge={finish}
      painted={painted}
      tag={{ room: { levelId, id: room.id }, parts: ['floor', 'slabEdge'] }}
      {...pick}
    />
  )
}

/** How far a ceiling hangs below the slab's underside, so the two do not fight for the same pixels. */
const CEILING_DROP = 0.004

/**
 * A room's ceiling: its polygon less the holes in the slab above, facing down, just under that slab's
 * underside. Only the brush picks it. `above` is the floor of the level over the room.
 */
function RoomCeiling({ levelId, aboveId, room, ceiling, above, nest }: { levelId: Id; aboveId: Id; room: Room; ceiling: WallFinish; above: number; nest: number }) {
  const cutOut = useSlabHoles(aboveId, room.polygon)
  // v56 (SPEC v56 rule 6): it stops at the wall's face along an opening through the floor over it, as that floor does.
  const windows = useWindowsThrough(aboveId)
  const holes = useMemo(() => [...cutOut, ...windowCuts(windows, room.polygon, 0)], [cutOut, windows, room.polygon])
  // The brush paints it; the measure tool's rays land on it (SPEC v14 rule 12).
  const painting = useUI((s) => s.tool === 'paint' || s.tool === 'measure')
  const geometry = useMemo(() => ceilingGeometry(room.polygon, holes), [room.polygon, holes])
  useEffect(() => () => geometry.dispose(), [geometry])
  const shown = useCutCeiling(room, holes, above, geometry)
  return (
    <mesh
      geometry={shown}
      material={slabEdgeFor(ceiling)}
      position-y={above - SLAB_THICKNESS - CEILING_DROP - nest}
      receiveShadow
      userData={pickData({ room: { levelId, id: room.id }, part: 'ceiling' })}
      raycast={painting ? Mesh.prototype.raycast : noRaycast}
    />
  )
}

/**
 * The ceiling with the holes cut shapes make in the slab over it (SPEC v14 rule 17): only a cut that passes right
 * through the slab, from its top to its underside, opens it; one that only notches the slab's top leaves it whole.
 * The cut is made with the ceiling's thin solid standing inside the slab, so it has the hole the slab has there
 * (a cut that ends between the slab and the ceiling still opens it), and it comes back where the ceiling hangs.
 * Only the downward face is drawn. The plain ceiling while nothing cuts it.
 */
function useCutCeiling(room: Room, holes: Vec2[][], above: number, plain: BufferGeometry): BufferGeometry {
  const solid = useMemo(() => ceilingSolid(room.polygon, holes), [room.polygon, holes])
  useEffect(() => () => solid.dispose(), [solid])
  const underside = above - SLAB_THICKNESS
  const inside = new Matrix4().makeTranslation(0, underside + (SLAB_THICKNESS - CEILING_SOLID_THICKNESS) / 2, 0)
  const key = `ceiling:${JSON.stringify([room.polygon, holes])}`
  return useCutGeometry(key, solid, inside, {
    faceGroup: () => CEILING_REST,
    hiddenGroup: CEILING_REST,
    uncut: plain,
    // Through the slab: below its underside, and up to its top, read as the level's floor (any room's, nested too).
    spans: [underside, above - FLOOR_SKIN],
  })
}

/** `nest` lowers an inner room's ceiling under the outer one's, as its floor sits above (NEST_STEP). */
function CeilingOf({ levelId, aboveId, room, above, nest }: { levelId: Id; aboveId: Id; room: Room; above: number; nest: number }) {
  const { ceiling } = useRoomLook(levelId, room)
  return <RoomCeiling levelId={levelId} aboveId={aboveId} room={room} ceiling={ceiling} above={above} nest={nest} />
}

/**
 * Where a level's ceilings hang from: the floor of the level stacked on it; v13: under a level with a base of its
 * own, the level's own wall tops plus the slab, as if one were stacked there. Null for a stacked level over it (its
 * floor is the place) and when none stands on it (a split level beside it starts lower: no ceilings, as under a roof).
 */
function ceilingFloor(doc: HouseDoc, levelId: Id, aboveId: Id): number | null {
  if (!hasLevelAbove(doc, levelId)) return null
  const over = doc.levels.find((level) => level.id === aboveId)
  return over?.base === undefined ? null : levelTop(doc, levelId) + SLAB_THICKNESS
}

/** The ceilings of one level's rooms, under the slab of the level over it, while that is shown. */
function LevelCeilings({ levelId, aboveId }: { levelId: Id; aboveId: Id }) {
  const here = useLevelPlace(levelId)
  const over = useLevelPlace(aboveId)
  const rooms = useRooms(levelId)
  const heights = useNestedHeights(rooms)
  const under = useHouse((s) => hasLevelAbove(s.doc, levelId))
  const lifted = useHouse((s) => ceilingFloor(s.doc, levelId, aboveId))
  if (!under || here.relation === 'above' || over.relation === 'above') return null
  return rooms.map((room) => (
    <SameCeiling
      key={room.id}
      levelId={levelId}
      aboveId={aboveId}
      room={room}
      above={lifted ?? over.base}
      nest={heights.get(room.id)! - AUTO_FLOOR_Y}
    />
  ))
}

/**
 * v57: compared by value (as the walls are): a wall that moves finds every room of its storey anew, and most of them say what they
 * said. All else that these draw by they ask the house for themselves.
 */
const [SameRoomFloor, SameRoomSlab, SameCeiling] = [memo(RoomFloor, sameValue), memo(RoomSlab, sameValue), memo(CeilingOf, sameValue)]

function LevelSlabs({ levelId }: { levelId: Id }) {
  const { base, relation } = useLevelPlace(levelId)
  const rooms = useRooms(levelId)
  const heights = useNestedHeights(rooms)
  // v57: the ones the walls' rests and the runs were worked out from (levelSlabOutlines), not the same once more.
  const drawn = useHouse((s) => levelSlabOutlines(s.doc, levelId))
  const windows = useWindowsThrough(levelId)
  // v42 (SPEC v42 rule F3): each room's slab less where its neighbours' stand, so no two lie over one strip.
  const slabs = useMemo(() => {
    const outlines = rooms.map((room, i) => ({ polygon: room.polygon, slab: drawn[i] }))
    return outlines.map((own, i) => ({ outline: own.slab, cuts: [...roomSlabCuts(outlines, i), ...windowCuts(windows, own.slab)] }))
  }, [rooms, drawn, windows])
  if (relation === 'above') return null
  return (
    <group position-y={base} userData={pickData({ room: { levelId } })}>
      {rooms.map((room, i) => (
        <SameRoomSlab
          key={room.id}
          levelId={levelId}
          base={base}
          room={room}
          cuts={slabs[i].cuts}
          top={heights.get(room.id)!}
          outline={slabs[i].outline}
        />
      ))}
    </group>
  )
}

export function AutoFloors() {
  const rooms = useRooms(GROUND_LEVEL_ID)
  const heights = useNestedHeights(rooms)
  const upper = useHouse(useShallow((s) => s.doc.levels.slice(1).map((level) => level.id)))
  const levelIds = useHouse(useShallow((s) => s.doc.levels.map((level) => level.id)))
  return (
    <>
      {rooms.map((room) => (
        <SameRoomFloor key={room.id} room={room} y={heights.get(room.id)!} />
      ))}
      {upper.map((levelId) => (
        <LevelSlabs key={levelId} levelId={levelId} />
      ))}
      {levelIds.slice(0, -1).map((levelId, i) => (
        <LevelCeilings key={levelId} levelId={levelId} aboveId={levelIds[i + 1]} />
      ))}
    </>
  )
}
