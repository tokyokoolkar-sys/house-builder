// Shapes that belong to a drawn floor or a roof (SPEC v50 rules 7 and 14). Such a shape stores where it stands, as every
// shape does, and every commit keeps that right in one place, as linked railings and followers are kept: whatever wrote
// the step, the shape goes with its floor or roof, stands at its height, and leaves when there is no place for it.
import { letGoOfHost } from '../../core/carrier'
import { placedShape, type Placement } from '../../core/placement'
import type { FloorShape, FreeShape, HouseDoc, Id, RoofShape, ShapeHost, Vec2 } from '../../core/types'
import { dropMissingMembers } from '../repeat/members'
import { settleJoins } from './join/joins'
import { fitsOn, seated, seatFor } from './knife/seat'
import { hostSurface, hostSurfaces, type FlatSurface } from './knife/surfaces'

/** Points this close are the same place: each is rounded to a tenth of a millimetre as it is placed, metres. */
const SAME_PLACE = 1.5e-3

type Host = FloorShape | RoofShape
const hostOf = (doc: HouseDoc, { kind, id }: ShapeHost): Host | undefined => (kind === 'floor' ? doc.floors[id] : doc.roofs[id])

const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= SAME_PLACE
const angleOf = (p: Vec2, q: Vec2) => Math.atan2(q.z - p.z, q.x - p.x)
const mod = (n: number, m: number) => ((n % m) + m) % m

/**
 * The move, turn or mirror that takes one outline to another, its points in the order a placed outline has them
 * (core/group placeOutline: a mirror reads them backwards from the first edge); null when it was reshaped.
 */
export function rigidMove(from: readonly Vec2[], to: readonly Vec2[]): Placement | null {
  const n = from.length
  if (n < 2 || to.length !== n) return null
  // Read along the longest edge, where rounding turns the angle the least.
  let k = 0
  const length = (i: number) => Math.hypot(from[(i + 1) % n].x - from[i].x, from[(i + 1) % n].z - from[i].z)
  for (let i = 1; i < n; i++) if (length(i) > length(k)) k = i
  const noise = SAME_PLACE / Math.max(length(k), SAME_PLACE)
  for (const mirror of [undefined, 'x'] as const) {
    const at = (i: number) => to[mirror ? mod(1 - i, n) : i]
    const seen = (p: Vec2): Vec2 => (mirror ? { x: -p.x, z: p.z } : p)
    const [a, b] = [from[k], from[(k + 1) % n]]
    const turned = angleOf(at(k), at((k + 1) % n)) - angleOf(seen(a), seen(b))
    const angle = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned))) <= noise ? 0 : turned
    const placement: Placement = { centre: a, mirror, angle, offset: { x: at(k).x - a.x, z: at(k).z - a.z } }
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const fits = from.every((p, i) => {
      const [x, z] = [(mirror ? -1 : 1) * (p.x - a.x), p.z - a.z]
      return near({ x: at(k).x + x * c - z * s, z: at(k).z + x * s + z * c }, at(i))
    })
    if (fits) return placement
  }
  return null
}

/** What of a floor or roof decides where a shape on it may stand. */
const form = (host: Host): string => {
  const { levelId, nodes, bulges, smooth, smoothBlend, roundness } = host
  return JSON.stringify([levelId, nodes, bulges, smooth, smoothBlend, roundness, 'overhangs' in host ? [host.overhangs, host.style] : host.height])
}

/** What of a shape is its own place: none of it changes when only its floor does. */
const place = ({ levelId, at, lift, rotation, outline, size, mode, host }: FreeShape): string => JSON.stringify([levelId, at, lift, rotation, outline, size, mode, host])

const samePose = (p: FreeShape, q: FreeShape): boolean =>
  near(p.at, q.at) && Math.abs(Math.sin((p.rotation.yaw - q.rotation.yaw) / 2)) < SAME_PLACE && JSON.stringify(p.size) === JSON.stringify(q.size)

/** Another part of the follower that made its floor or roof, which holds it now: one strip became two, or two one. */
function beside(doc: HouseDoc, shape: FreeShape, follower: Id | undefined): FlatSurface | null {
  if (follower === undefined || !doc.followers?.[follower]) return null
  const made = ({ on, id }: FlatSurface) => (on === 'floor' ? doc.floors[id] : doc.roofs[id])?.follower === follower
  return hostSurfaces(doc, shape.levelId).find((surface) => made(surface) && fitsOn(surface, shape)) ?? null
}

/** What a settle took away: cuts left with no place on their floor or roof, for the commit's message (rule 14). */
export interface HostedSettled {
  removedCuts: number
}

/**
 * Every shape on a floor or roof as the step leaves it. `before` is the house the step began on; null for a house just
 * loaded, whose shapes only take their floor's height.
 * - Its floor or roof gone: it goes too.
 * - Its floor or roof moved, turned or mirrored: it went along, or is carried here.
 * - Moved itself, off its floor or roof: it stands on what is under it there, or belongs to nothing.
 * - Its floor or roof reshaped from under it: a cut goes, with a message; a solid stays where it stands, on its own.
 */
export function settleHosted(before: HouseDoc | null, draft: HouseDoc): HostedSettled {
  const settled: HostedSettled = { removedCuts: 0 }
  let gone = false
  for (const shape of Object.values(draft.shapes)) {
    if (!shape.host) continue
    const { host: link } = shape
    const host = hostOf(draft, link)
    const old = before?.shapes[shape.id]
    const oldHost = before ? hostOf(before, link) : undefined
    if (!host && oldHost && old?.host) {
      const other = beside(draft, shape, oldHost.follower)
      if (other) {
        draft.shapes[shape.id] = seated(draft, shape, other)
        continue
      }
      delete draft.shapes[shape.id]
      gone = true
      continue
    }
    const surface = host ? hostSurface(draft, link) : null
    const letGo = () => {
      draft.shapes[shape.id] = letGoOfHost({ ...shape })
    }
    const reseat = () => {
      const seat = seatFor(draft, shape)
      if (seat) draft.shapes[shape.id] = seated(draft, shape, seat)
      else letGo()
    }
    if (!host || (!surface && !oldHost) || (host.levelId !== shape.levelId && shape.levelId !== old?.levelId)) {
      // A copy put down where its floor is not, or on another level.
      reseat()
      continue
    }
    if (!before || (!old && !oldHost)) {
      // Just loaded, or set down together with its floor: where it stands on it is as it was.
      if (surface) draft.shapes[shape.id] = seated(draft, shape, surface)
      continue
    }
    const reformed = oldHost !== undefined && form(oldHost) !== form(host)
    const moved = !old || place(old) !== place(shape)
    const move = reformed && old ? rigidMove(oldHost.nodes, host.nodes) : null
    const carried = move && old ? placedShape(old, move) : null
    // Sunk into the ground, a floor has nothing under it to cut (rule 8).
    const cuttable = surface !== null && !(surface.into === 'none' && shape.mode === 'cut')
    if (surface && cuttable && carried && old && (!moved || samePose(carried, shape))) {
      const next = moved ? shape : carried
      // Its points moved together, but its curves or overhangs may have changed under the shape.
      const stood = before && hostSurface(before, link)
      if (fitsOn(surface, next) || !stood || !fitsOn(stood, old)) {
        draft.shapes[shape.id] = seated(draft, next, surface)
        continue
      }
    }
    if (!reformed && !moved) {
      if (surface) draft.shapes[shape.id] = seated(draft, shape, surface)
      continue
    }
    const other = surface && fitsOn(surface, shape) ? surface : beside(draft, shape, host.follower)
    if (other) draft.shapes[shape.id] = seated(draft, shape, other)
    else if (moved && !reformed) reseat()
    else if (shape.mode === 'solid') letGo()
    else {
      delete draft.shapes[shape.id]
      gone = true
      settled.removedCuts += 1
    }
  }
  if (gone) {
    dropMissingMembers(draft)
    settleJoins(draft)
  }
  return settled
}

/** What an edit that takes cuts away with it is told (SPEC v50 rule 14). */
export const removedCutsMessage = (count: number): string => (count === 1 ? 'Removed 1 cut that no longer fits' : `Removed ${count} cuts that no longer fit`)
