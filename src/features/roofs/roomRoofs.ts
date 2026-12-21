// v49 (round 2 Q1, Q2, Q4; round 3 Q1, Q2): the roofs the Roof tool's Room mode makes, each linked to what it roofs:
// a room, a drawn floor no room holds (R7, a Floor -> Roof follower), the whole level; and "Follow room" for a roof
// already sitting on one. Each returns what one commit adds, as the settle leaves it (the preview draws that), or why
// it cannot.
import { useHouse } from '../../core/store'
import type { FloorShape, Follower, HouseDoc, Id, RoofShape, RoofStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { newFollower } from '../follow/pairs'
import { linkOutline, linkTo, roomUnder } from '../follow/roomLink'
import { isCovered, levelAboveOver, openAbove, roofsOn, roomGroups } from '../follow/roomTargets'
import { settleFollowers } from '../follow/settle'
import { floorOutline } from '../floors/floorOutline'
import type { Room } from '../walls/rooms'
import { roomsFor } from '../walls/useRooms'
import { closingError } from './draft'
import { floorRoofOutline, newRoof, roofOutlineOfRoom, type NewRoofChoices } from './room'
import { ROOF_STYLE_CHOICES } from './styleChoices'

export const ALREADY_ROOFED = 'Already has a roof'
export const NO_ROOMS = 'No closed rooms on this level'
export const ALL_ROOFED = 'Every room here has a roof, the level above over it, or the sky open above it'

/** What one commit adds; `note` says how Whole level's styles fell back. */
export interface Linked {
  roofs: RoofShape[]
  followers: Follower[]
  note?: string
}

type Outline = { nodes: RoofShape['nodes']; bulges: RoofShape['bulges'] }

/** A follower's chosen style: absent for flat, as a new v48 follower's. */
const chosenStyle = (style: RoofStyle): { style?: RoofStyle } => (style === 'flat' ? {} : { style })

/** The roofs and followers added to the house and settled: what the commit leaves, ids and all. */
export function settledLinks(doc: HouseDoc, added: Linked): Linked {
  const draft = structuredClone(doc)
  for (const roof of added.roofs) draft.roofs[roof.id] = structuredClone(roof)
  draft.followers = { ...draft.followers }
  for (const follower of added.followers) draft.followers[follower.id] = structuredClone(follower)
  settleFollowers(doc, draft)
  return {
    ...added,
    roofs: added.roofs.map((roof) => draft.roofs[roof.id]).filter((roof): roof is RoofShape => roof !== undefined),
    followers: added.followers.map((follower) => draft.followers?.[follower.id]).filter((follower): follower is Follower => follower !== undefined),
  }
}

/** A new roof from the tool's choices in `style` on `outline`, and its follower. */
function linkedRoof(outline: Outline, choices: NewRoofChoices, style: RoofStyle, follower: (id: Id) => Follower): Linked {
  const id = crypto.randomUUID()
  return {
    roofs: [{ ...newRoof(crypto.randomUUID(), outline, { ...choices, style }), follower: id }],
    followers: [{ ...follower(id), ...chosenStyle(style) } as Follower],
  }
}

/** The roofs settled, or why not: a style the settle could not keep on the outline it drew (its own fit, roofGeometry styleFits). */
function keptStyle(made: Linked, style: RoofStyle): Linked | string {
  const lost = made.roofs.find((roof) => roof.style !== style)
  return lost ? `${STYLE_WORD.get(style)?.label ?? style} ${STYLE_WORD.get(style)?.needs ?? 'does not fit'}` : made
}

/** Room mode's click on a room: a roof linked to it, unless a roof already covers it (round 3 Q1). */
export function roofForRoom(doc: HouseDoc, room: Room, choices: NewRoofChoices): Linked | string {
  if (isCovered(room.polygon, roofsOn(doc, choices.levelId))) return ALREADY_ROOFED
  const outline = roofOutlineOfRoom(linkOutline(room.outline))
  const problem = closingError(outline.nodes, choices.style, outline.bulges)
  if (problem) return problem
  const walls = linkTo(doc, room)
  return keptStyle(settledLinks(doc, linkedRoof(outline, choices, choices.style, (id) => newFollower(id, 'room-roof', choices.levelId, 'left', walls))), choices.style)
}

/** Room mode's click on a drawn floor no room holds (R7): a Floor -> Roof follower over it (round 3 Q2). */
export function roofForFloor(doc: HouseDoc, floor: FloorShape, choices: NewRoofChoices): Linked | string {
  if (isCovered(floorOutline(floor), roofsOn(doc, floor.levelId))) return ALREADY_ROOFED
  const outline = floorRoofOutline(floor)
  const problem = closingError(outline.nodes, choices.style, outline.bulges)
  if (problem) return problem
  return keptStyle(settledLinks(doc, linkedRoof(outline, choices, choices.style, (id) => newFollower(id, 'floor-roof', floor.id))), choices.style)
}

const STYLE_WORD = new Map(ROOF_STYLE_CHOICES.map(({ style, label, needs }) => [style, { label, needs }]))

/**
 * Round 2 Q4, round 3 Q1: a roof over each group of the level's rooms no roof covers and the level above does not
 * stand over, linked to the group's outside walls; the tool's style where it fits, else hip, else flat, the note
 * saying so.
 */
export function wholeLevelRoofs(doc: HouseDoc, choices: NewRoofChoices): Linked | string {
  const rooms = roomsFor(doc, choices.levelId)
  if (rooms.length === 0) return NO_ROOMS
  const roofs = roofsOn(doc, choices.levelId)
  const above = levelAboveOver(doc, choices.levelId)
  const sky = openAbove(doc, choices.levelId)
  const open = rooms.filter((room) => !isCovered(room.polygon, roofs) && !isCovered(room.polygon, above) && !isCovered(room.polygon, sky))
  const made: Linked = { roofs: [], followers: [] }
  const fellTo = new Map<RoofStyle, number>()
  for (const group of roomGroups(doc, choices.levelId, open)) {
    const outline = roofOutlineOfRoom(linkOutline(group.face.outline))
    const style = ([choices.style, 'hip', 'flat'] as const).find((one) => closingError(outline.nodes, one, outline.bulges) === null)
    if (!style) continue
    if (style !== choices.style) fellTo.set(style, (fellTo.get(style) ?? 0) + 1)
    const one = linkedRoof(outline, choices, style, (id) => newFollower(id, 'room-roof', choices.levelId, 'left', group.room))
    made.roofs.push(...one.roofs)
    made.followers.push(...one.followers)
  }
  if (made.roofs.length === 0) return ALL_ROOFED
  const settled = settledLinks(doc, made)
  // A style the settle could not keep on the outline it drew (its own fit) fell to what it drew. Paired by id: a roof
  // the settle dropped would otherwise shift the pairs.
  const askedFor = new Map(made.roofs.map((roof) => [roof.id, roof.style]))
  settled.roofs.forEach((roof) => {
    const asked = askedFor.get(roof.id)
    if (asked === undefined || roof.style === asked) return
    if (asked !== choices.style) fellTo.set(asked, (fellTo.get(asked) ?? 1) - 1)
    fellTo.set(roof.style, (fellTo.get(roof.style) ?? 0) + 1)
  })
  const word = STYLE_WORD.get(choices.style)
  const fell = [...fellTo]
    .filter(([, count]) => count > 0)
    .map(([style, count]) => `${count} ${count === 1 ? 'roof' : 'roofs'} ${STYLE_WORD.get(style)?.label.toLowerCase()}`)
  const note = fell.length > 0 && word ? `${word.label} ${word.needs ?? 'does not fit'}: ${fell.join(', ')}` : undefined
  return { ...settled, ...(note ? { note } : {}) }
}

/** One commit adding what a Room mode press made, its note as a toast. */
export function commitLinked(label: string, made: Linked): void {
  useHouse.getState().commit(label, (house) => {
    for (const roof of made.roofs) house.roofs[roof.id] = structuredClone(roof)
    house.followers = { ...house.followers }
    for (const follower of made.followers) house.followers[follower.id] = structuredClone(follower)
  })
  if (made.note) useUI.getState().toast(made.note)
}

/** Whether two records are one, numbers to a micrometre (the settle keeps outlines to 1e-6, follow/path tidyOutline). */
function nearlySame(p: unknown, q: unknown): boolean {
  if (typeof p === 'number' && typeof q === 'number') return Math.abs(p - q) <= 1e-6
  if (Array.isArray(p) && Array.isArray(q)) return p.length === q.length && p.every((item, i) => nearlySame(item, q[i]))
  if (p && q && typeof p === 'object' && typeof q === 'object') {
    const keys = new Set([...Object.keys(p), ...Object.keys(q)].filter((key) => (p as Record<string, unknown>)[key] !== undefined || (q as Record<string, unknown>)[key] !== undefined))
    return [...keys].every((key) => nearlySame((p as Record<string, unknown>)[key], (q as Record<string, unknown>)[key]))
  }
  return p === q
}

/**
 * Round 2 Q2: "Follow room" for a roof whose outline sits exactly on a room: the link, when following leaves the roof
 * as it is (its outline, edge numbers, overhangs, high side, dormers); null when it would change it, or the roof
 * already follows, or its Smooth points or blend would be read differently.
 */
export function followRoomFor(doc: HouseDoc, roof: RoofShape): Linked | null {
  if (roof.follower !== undefined || roof.smooth?.some(Boolean) || roof.smoothBlend) return null
  const face = roomUnder(doc, roof.levelId, roof, roofOutlineOfRoom)
  if (!face) return null
  const id = crypto.randomUUID()
  const follower = { ...newFollower(id, 'room-roof', roof.levelId, 'left', face.walls), ...chosenStyle(roof.style) } as Follower
  const settled = settledLinks(doc, { roofs: [{ ...roof, follower: id }], followers: [follower] })
  const after = settled.roofs[0]
  return after && nearlySame({ ...after, follower: undefined }, roof) ? settled : null
}
