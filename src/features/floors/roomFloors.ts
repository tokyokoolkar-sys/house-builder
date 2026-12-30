// v49 (round 2 Q3, Q4; round 3 Q1, Q2): the floors the Floor tool makes on a level over the rooms of the
// level directly below, each linked to its room (Room -> Floor): one room a click, or the whole level. Each returns
// what one commit adds, as the settle leaves it (the preview draws that), or why it cannot.
import { GROUND_LEVEL_ID, SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase, levelBelow, levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, FloorShape, Follower, HouseDoc, Id, Level, RoomWall } from '../../core/types'
import { useUI, type FloorSettings } from '../../core/ui'
import { sayCapOnce } from '../catalog/capSaid'
import { finishesThatFit } from '../catalog/catalogRules'
import { newFollower } from '../follow/pairs'
import { linkOutline, linkTo } from '../follow/roomLink'
import { isCovered, levelAboveOver, openAbove, roomGroups } from '../follow/roomTargets'
import { settleFollowers } from '../follow/settle'
import type { Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'

export const ALREADY_FLOORED = 'Already has a floor'
export const GROUND_HAS_FLOORS = 'Rooms here already have floors'
export const NO_LEVEL_BELOW = 'No storey directly below'
export const NO_ROOMS_BELOW = 'No closed rooms on the storey below'
export const ALL_FLOORED = 'Every room below has a floor over it, or the sky open above it'
/** a level's floor within this of the slab's top over the level below stands on it (m) */
const STANDS_ON = 1e-6

/** What one commit adds. */
export interface FloorLinks {
  floors: FloorShape[]
  followers: Follower[]
}

/** The tool's choices for a new floor: its finish and side; a floor over a room stands at the level's floor (height 0). */
export interface NewFloorChoices {
  material: FloorFinishKind
  settings: FloorSettings
}

/**
 * The level whose rooms are floored from `levelId`: the one directly below, this level's floor on its top (one slab
 * up); or why none. A level lifted clear of the one below, or a split level starting lower, stands on nothing there.
 */
export function levelUnder(doc: HouseDoc, levelId: Id): Level | string {
  if (levelId === GROUND_LEVEL_ID) return GROUND_HAS_FLOORS
  const below = levelBelow(doc, levelId)
  const onIt = below !== null && Math.abs(levelBase(doc, levelId) - (levelTop(doc, below.id) + SLAB_THICKNESS)) <= STANDS_ON
  return below && onIt ? below : NO_LEVEL_BELOW
}

/** The floors and followers added to the house and settled: what the commit leaves, ids and all. */
export function settledFloors(doc: HouseDoc, added: FloorLinks): FloorLinks {
  const draft = structuredClone(doc)
  for (const floor of added.floors) draft.floors[floor.id] = structuredClone(floor)
  draft.followers = { ...draft.followers }
  for (const follower of added.followers) draft.followers[follower.id] = structuredClone(follower)
  settleFollowers(doc, draft)
  return {
    floors: added.floors.map((floor) => draft.floors[floor.id]).filter((floor): floor is FloorShape => floor !== undefined),
    followers: added.followers.map((follower) => draft.followers?.[follower.id]).filter((follower): follower is Follower => follower !== undefined),
  }
}

/** A new floor on `levelId` over `outline`, from the tool's choices, and its follower linked to `room` on `below`. */
function linkedFloor(levelId: Id, below: Id, outline: { nodes: FloorShape['nodes']; bulges: number[] }, room: RoomWall[], choices: NewFloorChoices): FloorLinks {
  const id = crypto.randomUUID()
  const floor: FloorShape = {
    id: crypto.randomUUID(),
    levelId,
    nodes: outline.nodes.map((p) => ({ x: p.x, z: p.z })),
    ...(outline.bulges.some((bulge) => bulge !== 0) ? { bulges: [...outline.bulges] } : {}),
    finish: DEFAULT_FINISH.floor(choices.material),
    ...structuredClone(choices.settings),
    height: 0,
    follower: id,
  }
  return { floors: [floor], followers: [newFollower(id, 'room-floor', below, 'left', room)] }
}

/** A click over a room below: a floor over it on `levelId`, linked, unless this level already covers it. */
export function floorForRoom(doc: HouseDoc, levelId: Id, room: Room, choices: NewFloorChoices): FloorLinks | string {
  const below = levelUnder(doc, levelId)
  if (typeof below === 'string') return below
  if (isCovered(room.polygon, levelAboveOver(doc, below.id))) return ALREADY_FLOORED
  return settledFloors(doc, linkedFloor(levelId, below.id, linkOutline(room.outline), linkTo(doc, room), choices))
}

/**
 * Round 2 Q4 for floors: a floor over each group of the rooms below that this level does not already cover nor leave
 * open to the sky (a void of its own over them), linked to the group's outside walls.
 */
export function wholeLevelFloors(doc: HouseDoc, levelId: Id, choices: NewFloorChoices): FloorLinks | string {
  const under = levelUnder(doc, levelId)
  if (typeof under === 'string') return under
  const below = under.id
  const rooms = roomsFor(doc, below)
  if (rooms.length === 0) return NO_ROOMS_BELOW
  const covered = levelAboveOver(doc, below)
  const sky = openAbove(doc, below)
  const open = rooms.filter((room) => !isCovered(room.polygon, covered) && !isCovered(room.polygon, sky))
  const made: FloorLinks = { floors: [], followers: [] }
  for (const group of roomGroups(doc, below, open)) {
    const one = linkedFloor(levelId, below, linkOutline(group.face.outline), group.room, choices)
    made.floors.push(...one.floors)
    made.followers.push(...one.followers)
  }
  return made.floors.length === 0 ? ALL_FLOORED : settledFloors(doc, made)
}

/** The settings with the sides a new floor can have: a texture the house has no room for is left out. The same ones where it fits. */
export function fittingFloor(doc: HouseDoc, settings: FloorSettings): FloorSettings {
  const { sides } = finishesThatFit(doc, { sides: settings.sideFinish })
  return sides === settings.sideFinish ? settings : { ...settings, sideFinish: sides }
}

/** What is placed now; that a texture was left out is said once. */
export const floorChoices = (): NewFloorChoices => {
  const { floorMaterial, floorSettings } = useUI.getState()
  const settings = fittingFloor(useHouse.getState().doc, floorSettings)
  if (settings !== floorSettings) sayCapOnce()
  return { material: floorMaterial, settings }
}

/** One commit adding what a press made. */
export function commitFloorLinks(label: string, made: FloorLinks): void {
  useHouse.getState().commit(label, (house) => {
    for (const floor of made.floors) house.floors[floor.id] = structuredClone(floor)
    house.followers = { ...house.followers }
    for (const follower of made.followers) house.followers[follower.id] = structuredClone(follower)
  })
}
