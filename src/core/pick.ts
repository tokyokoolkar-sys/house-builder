// What a mesh in the scene is (SPEC v8): every object's root carries a pick tag in userData, so
// scene-level code (box select, group drag, the brush, double-click) can tell what a ray hit
// without each feature wiring its own handler. Parts (a wall's side, a door's frame) are tagged on
// inner meshes by the features that draw them.
import type { Intersection, Object3D } from 'three'
import { roomsFor } from '../features/walls/useRooms'
import { pointInPolygon } from './geometry'
import { inRepeat, liftSelection } from '../features/repeat/members'
import { withFollowerParts } from '../features/follow/group'
import { useHouse } from './store'
import type { HouseDoc, Id, Selection } from './types'
import { setSelectionLift, setSelectionWiden } from './ui'
import { virtualOf } from './virtual'

/** The paintable parts of objects (SPEC v6 Q6). */
export type PartName =
  | 'sideA'
  | 'sideB'
  | 'bandA'
  | 'bandB'
  /** v16: a wall's facade layer on side A or side B (SPEC v16 rule 14) */
  | 'facadeA'
  | 'facadeB'
  | 'slopes'
  | 'ends'
  | 'door'
  | 'frame'
  | 'top'
  | 'sides'
  | 'floor'
  | 'ceiling'
  | 'body'
  /** the edge and underside of an upper floor's slab: v56 (SPEC v56 rule 4) of a room's or a drawn floor's own */
  | 'slabEdge'
  /** v56 (SPEC v56 rule 3): the upright face inside a hole in a slab, of the opening, stair or cut that makes it */
  | 'rim'

/** A mesh's part, for a mesh holding one (`part`) or several as material groups (`parts`, by material index; null = no part). */
interface Parts {
  part?: PartName
  parts?: readonly (PartName | null)[]
}

export type PickTag = Parts &
  (
    | /** a stored object */
    { selection: Selection }
    | /** an automatic room's floor or ceiling: the room is found from the hit point (selectRoomAt); `id` names the derived room this mesh draws */
    { room: { levelId: Id; id?: Id } }
  )

/** On an inner mesh: which part (or parts) of the tagged object above it this is. */
export type PartTag = Parts

const KEY = 'pick'

/** Spread into a mesh's or group's userData: `userData={pickData(tag)}`. */
export const pickData = (tag: PickTag | PartTag) => ({ [KEY]: tag })

/**
 * The tag of the object a ray hit, from the hit mesh up through its parents; the nearest tag wins, and a part found
 * below fills in a parent's tag. A repeat's copy (SPEC v12) answers as the member it copies, so the brush paints the
 * member; selecting it selects the repeat (liftSelection, below).
 */
export function pickOf(object: Object3D | null): PickTag | null {
  let part: PartName | undefined
  for (let node = object; node; node = node.parent) {
    const tag = node.userData?.[KEY] as PickTag | PartTag | undefined
    if (!tag) continue
    part ??= tag.part
    if (!('selection' in tag || 'room' in tag)) continue
    const found = part && !tag.part ? { ...tag, part } : tag
    const copy = 'selection' in found && found.selection.kind !== 'room' ? virtualOf(found.selection.id) : null
    return copy && 'selection' in found ? { ...found, selection: { kind: found.selection.kind, id: copy.memberId } as Selection } : found
  }
  return null
}

/**
 * The exact part a ray hit: a mesh holding several parts as material groups answers by the hit face's
 * material index. Undefined for faces that take no finish (glass, a wall's ends).
 */
export function partOf(hit: Pick<Intersection, 'object' | 'face'>): PartName | undefined {
  for (let node: Object3D | null = hit.object; node; node = node.parent) {
    const tag = node.userData?.[KEY] as PickTag | PartTag | undefined
    if (!tag) continue
    if (tag.parts) return tag.parts[hit.face?.materialIndex ?? 0] ?? undefined
    if (tag.part) return tag.part
    if ('selection' in tag || 'room' in tag) return undefined
  }
  return undefined
}

// Whatever picks it (a click on a mesh, the box, Shift-click), a repeat's copy or member selects the repeat; v48 (SPEC
// v48 rule 5), a follower's part selects all its parts.
setSelectionLift((next, current) => withFollowerParts(useHouse.getState().doc, liftSelection(useHouse.getState().doc, next, current)))
setSelectionWiden((one) => withFollowerParts(useHouse.getState().doc, [one]))

/**
 * Whether two selections name the same object. A room is the same room when one of its level's
 * rooms holds both pinned points: an unedited room gets a fresh id on every click (SPEC v8).
 */
export function sameSelection(doc: HouseDoc, p: Selection, q: Selection): boolean {
  // A repeat is the same object as each of its members and copies (SPEC v12 rule 3).
  if (p.kind === 'repeat' && q.kind !== 'repeat') return inRepeat(doc, q, p.id)
  if (q.kind === 'repeat' && p.kind !== 'repeat') return inRepeat(doc, p, q.id)
  if (p.kind !== q.kind) return false
  if (p.kind !== 'room' || q.kind !== 'room') return p.id === q.id
  if (p.id === q.id) return true
  if (p.levelId !== q.levelId) return false
  return roomsFor(doc, p.levelId).some((room) => pointInPolygon(p.at, room.polygon) && pointInPolygon(q.at, room.polygon))
}
