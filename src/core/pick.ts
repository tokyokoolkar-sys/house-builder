// What a mesh in the scene is (SPEC v8): every object's root carries a pick tag in userData, so
// scene-level code (box select, group drag, the brush, double-click) can tell what a ray hit
// without each feature wiring its own handler. Parts (a wall's side, a door's frame) are tagged on
// inner meshes by the features that draw them.
import type { Object3D } from 'three'
import { roomsFor } from '../features/walls/useRooms'
import { pointInPolygon } from './geometry'
import type { HouseDoc, Id, Selection } from './types'

/** The paintable parts of objects (SPEC v6 Q6). */
export type PartName =
  | 'sideA'
  | 'sideB'
  | 'bandA'
  | 'bandB'
  | 'slopes'
  | 'ends'
  | 'door'
  | 'frame'
  | 'top'
  | 'sides'
  | 'floor'
  | 'ceiling'
  | 'body'

export type PickTag =
  /** a stored object */
  | { selection: Selection; part?: PartName }
  /** an automatic room's floor or ceiling: the room is found from the hit point (selectRoomAt) */
  | { room: { levelId: Id }; part?: PartName }

/** On an inner mesh: which part of the tagged object above it this is. */
export interface PartTag {
  part: PartName
}

const KEY = 'pick'

/** Spread into a mesh's or group's userData: `userData={pickData(tag)}`. */
export const pickData = (tag: PickTag | PartTag) => ({ [KEY]: tag })

/** The tag of the object a ray hit, from the hit mesh up through its parents; the nearest tag wins, and a part found below fills in a parent's tag. */
export function pickOf(object: Object3D | null): PickTag | null {
  let part: PartName | undefined
  for (let node = object; node; node = node.parent) {
    const tag = node.userData?.[KEY] as PickTag | PartTag | undefined
    if (!tag) continue
    part ??= tag.part
    if ('selection' in tag || 'room' in tag) return part && !tag.part ? { ...tag, part } : tag
  }
  return null
}

/**
 * Whether two selections name the same object. A room is the same room when one of its level's
 * rooms holds both pinned points: an unedited room gets a fresh id on every click (SPEC v8).
 */
export function sameSelection(doc: HouseDoc, p: Selection, q: Selection): boolean {
  if (p.kind !== q.kind) return false
  if (p.kind !== 'room' || q.kind !== 'room') return p.id === q.id
  if (p.id === q.id) return true
  if (p.levelId !== q.levelId) return false
  return roomsFor(doc, p.levelId).some((room) => pointInPolygon(p.at, room.polygon) && pointInPolygon(q.at, room.polygon))
}
