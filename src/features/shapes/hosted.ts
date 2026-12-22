// Shapes that belong to a drawn floor or a roof (SPEC v50 rules 7, 11 and 14). Such a shape stores where it stands, as every
// shape does, and every commit keeps that right in one place, as linked railings and followers are kept: whatever wrote
// the step, the shape goes with its floor or roof, stands at its height, and leaves when there is no place for it.
import { letGoOfHost } from '../../core/carrier'
import { placedShape, type Placement } from '../../core/placement'
import type { FloorShape, FreeShape, HouseDoc, Id, RoofShape, ShapeHost, Vec2 } from '../../core/types'
import { dropMissingMembers } from '../repeat/members'
import { settleJoins } from './join/joins'
import { laidMiddle } from './flat'
import { fitsOn, seated, seatedIfFits, seatFor } from './knife/seat'
import { hostSurfaces, hostTops, topUnder, type FlatSurface } from './knife/surfaces'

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

const stays = ({ mirror, angle, offset }: Placement): boolean => !mirror && !angle && !offset?.x && !offset?.z

/**
 * What of a floor or roof decides where a shape on it may stand: its own form, or a pitched roof's faces as they come out,
 * which the walls under its eaves, its level and its dormers move too.
 */
const form = (host: Host, tops: readonly FlatSurface[]): string => {
  const { levelId, nodes, bulges, smooth, smoothBlend, roundness } = host
  if (tops.some(({ slope, cone }) => slope || cone)) return JSON.stringify([levelId, tops.map(({ y, slope, cone, rings, taken }) => [y, slope, cone, rings, taken])])
  return JSON.stringify([levelId, nodes, bulges, smooth, smoothBlend, roundness, 'overhangs' in host ? [host.overhangs, host.style] : host.height])
}

/** What of a shape is its own place: none of it changes when only its floor does. */
const place = ({ levelId, at, lift, rotation, outline, size, mode, lean, host }: FreeShape): string => JSON.stringify([levelId, at, lift, rotation, outline, size, mode, lean, host])

const samePose = (p: FreeShape, q: FreeShape): boolean =>
  near(p.at, q.at) && Math.abs(Math.sin((p.rotation.yaw - q.rotation.yaw) / 2)) < SAME_PLACE && JSON.stringify(p.size) === JSON.stringify(q.size)

/** Another part of the follower that made its floor or roof, which holds it now: one strip became two, or two one. */
function beside(doc: HouseDoc, shape: FreeShape, follower: Id | undefined): FreeShape | null {
  if (follower === undefined || !doc.followers?.[follower]) return null
  const made = ({ on, id }: FlatSurface) => (on === 'floor' ? doc.floors[id] : doc.roofs[id])?.follower === follower
  for (const surface of hostSurfaces(doc, shape.levelId)) {
    const next = made(surface) ? seatedIfFits(doc, shape, surface) : null
    if (next) return next
  }
  return null
}

/** What a settle took away: cuts left with no place on their floor or roof, for the commit's message (rule 14). */
export interface HostedSettled {
  removedCuts: number
  /** roof cuts put where no roof has a place for them: a moved or turned one stays where it was, a copy is not made */
  refusedCuts: number
}

/**
 * Every shape on a floor or roof as the step leaves it. `before` is the house the step began on; null for a house just
 * loaded, whose shapes only take their floor's height.
 * - Its floor or roof gone: it goes too.
 * - Its floor or roof moved, turned or mirrored: it went along, or is carried here.
 * - Its roof pitched otherwise: it keeps its spot on the plan and the way it lies to the eave, and tilts with the slope.
 * - Moved itself, off its floor or roof: it stands on what is under it there, or belongs to nothing. A cut in a roof goes to
 *   another roof or stays where it was: a floor under it would be holed a storey further down.
 * - Its floor or roof reshaped from under it: a cut goes, with a message; a solid stays where it stands, on its own.
 */
export function settleHosted(before: HouseDoc | null, draft: HouseDoc): HostedSettled {
  const settled: HostedSettled = { removedCuts: 0, refusedCuts: 0 }
  let gone = false
  // A roof's faces take some working out, and nothing below changes them: once for each floor or roof, as it was and as it is.
  const known = new Map<HouseDoc, Map<string, FlatSurface[]>>([before, draft].flatMap((doc) => (doc ? [[doc, new Map<string, FlatSurface[]>()]] : [])))
  const topsOf = (doc: HouseDoc, link: ShapeHost): FlatSurface[] => {
    const [kept, key] = [known.get(doc)!, `${link.kind}:${link.id}`]
    const found = kept.get(key) ?? hostTops(doc, link)
    kept.set(key, found)
    return found
  }
  for (const shape of Object.values(draft.shapes)) {
    if (!shape.host) continue
    const { host: link } = shape
    const host = hostOf(draft, link)
    const old = before?.shapes[shape.id]
    const oldHost = before ? hostOf(before, link) : undefined
    const put = (next: FreeShape) => void (draft.shapes[shape.id] = next)
    if (!host && oldHost && old?.host) {
      const other = beside(draft, shape, oldHost.follower)
      if (other) put(other)
      else {
        delete draft.shapes[shape.id]
        gone = true
      }
      continue
    }
    const tops = host ? topsOf(draft, link) : []
    /** The top under a shape's middle, of its own floor or roof. */
    const under = (one: FreeShape) => topUnder(tops, laidMiddle(one))
    const letGo = () => put(letGoOfHost({ ...shape }))
    // How far it was turned by hand on a slope: its own yaw is the eave's there, so any other is a turn.
    const turned = old ? shape.rotation.yaw - old.rotation.yaw : undefined
    const remove = (reason: keyof HostedSettled = 'removedCuts') => {
      delete draft.shapes[shape.id]
      gone = true
      settled[reason] += 1
    }
    const reseat = () => {
      const roofCut = shape.mode === 'cut' && link.kind === 'roof'
      const seat = seatFor(draft, shape, turned, roofCut)
      if (seat) put(seat)
      else if (!roofCut) letGo()
      else if (host && old?.mode === 'cut' && old.host) {
        put(structuredClone(old))
        settled.refusedCuts += 1
      } else remove(before && !old ? 'refusedCuts' : 'removedCuts')
    }
    if (!host || (!tops.length && !oldHost) || (host.levelId !== shape.levelId && shape.levelId !== old?.levelId)) {
      // A copy put down where its floor is not, or on another level.
      reseat()
      continue
    }
    if (!before || (!old && !oldHost)) {
      // Just loaded, or set down together with its floor: where it stands on it is as it was.
      const surface = under(shape)
      if (surface) put(seated(draft, shape, surface, 0))
      continue
    }
    const reformed = oldHost !== undefined && form(oldHost, topsOf(before, link)) !== form(host, tops)
    const moved = !old || place(old) !== place(shape)
    if (!reformed && !moved) {
      const surface = under(shape)
      if (surface) put(seated(draft, shape, surface, 0))
      continue
    }
    const move = reformed && old ? rigidMove(oldHost.nodes, host.nodes) : null
    // One whose outline stayed where it was moves nothing, not even by a placed point's rounding.
    const carried = move && old ? (stays(move) ? old : placedShape(old, move)) : null
    if (carried && old && (!moved || samePose(carried, shape))) {
      const next = moved ? shape : carried
      const surface = under(next)
      // Sunk into the ground, a floor has nothing under it to cut (rule 8).
      if (surface && !(surface.into === 'none' && next.mode === 'cut')) {
        const stands = seated(draft, next, surface, 0)
        // Its points moved together, but its curves, overhangs or slopes may have changed under the shape.
        const stood = topUnder(topsOf(before, link), laidMiddle(old))
        if (fitsOn(surface, stands) || !stood || !fitsOn(stood, old)) {
          put(stands)
          continue
        }
      }
    }
    const next = seatedIfFits(draft, shape, under(shape), reformed ? 0 : turned) ?? beside(draft, shape, host.follower)
    if (next) put(next)
    else if (moved && !reformed) reseat()
    else if (shape.mode === 'solid') letGo()
    else remove()
  }
  if (gone) {
    dropMissingMembers(draft)
    settleJoins(draft)
  }
  return settled
}

/** What a cut in a roof is told where it has no room to go, or to turn. */
export const NO_ROOM_ON_ROOF = 'No room there on the roof'

/** What an edit that takes cuts away with it is told (SPEC v50 rule 14). */
export const removedCutsMessage = (count: number): string => (count === 1 ? 'Removed 1 cut that no longer fits' : `Removed ${count} cuts that no longer fit`)
