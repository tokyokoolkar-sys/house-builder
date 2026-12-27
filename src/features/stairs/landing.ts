// v13: where a stair stands and how high it climbs. A stair's foot on a platform takes the platform's height as its
// bottom (SPEC v13 rule 10), and its head on a platform takes the climb up to it (rule 17). Also whether its top
// reaches the floor above, which is the only time it cuts a hole there (rule 17). Pure, tested.
import { STAIR_CLIMB_MIN } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { bottomOf, levelAbove, levelBase, stairClimb, stairRise } from '../../core/levels'
import { isBent, stairArrival } from '../../core/stairs'
import type { FloorShape, HouseDoc, Id, Stair, Vec2 } from '../../core/types'
import { floorOutline } from '../floors/floorOutline'

const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6
/** closer than this, the stair's top is the floor above */
const REACH = 0.01

/** The platforms of this level that lie under a point: drawn floors raised above the level floor. */
export function platformsAt(doc: HouseDoc, levelId: Id, p: Vec2): FloorShape[] {
  return Object.values(doc.floors).filter((floor) => floor.levelId === levelId && floor.height > 0 && pointInPolygon(p, floorOutline(floor)))
}

/** What says where a stair's foot and head stand. */
type Standing = Pick<Stair, 'levelId' | 'at' | 'dir' | 'width' | 'kind' | 'turn' | 'split' | 'bends' | 'going' | 'base'>

/**
 * The stair's head: the middle of its arrival edges, where one steps off onto the floor above; null for none. v55: `climb`
 * is how high a stair with `bends` climbs, up to the floor above when left out: fewer steps end its last flight elsewhere.
 */
export function headOf(doc: HouseDoc, stair: Standing, climb?: number): Vec2 | null {
  // The arrival edges move only with the split of an L or U and the going, which the natural climb sets, so they are
  // read at that.
  const natural = tidy(stairClimb(doc, stair.levelId) - (stair.base ?? 0))
  const arrival = stairArrival({ ...stair, going: stair.going }, isBent(stair) ? (climb ?? natural) : natural)
  if (arrival.length === 0) return null
  const sum = arrival.reduce((acc, [a, b]) => ({ x: acc.x + (a.x + b.x) / 2, z: acc.z + (a.z + b.z) / 2 }), { x: 0, z: 0 })
  return { x: sum.x / arrival.length, z: sum.z / arrival.length }
}

/**
 * The climbs to the platforms under the stair's head: those above the stair's bottom and below the floor above (or the
 * top of the level, when there is none).
 */
export function climbsUnderHead(doc: HouseDoc, stair: Standing): number[] {
  const bottom = bottomOf(stair)
  const ceiling = stairClimb(doc, stair.levelId)
  // v55: each platform is asked with the head where it is when the stair climbs just that high (headOf).
  const fits = Object.values(doc.floors).filter((floor) => {
    if (floor.levelId !== stair.levelId || floor.height < bottom + STAIR_CLIMB_MIN - 1e-9 || floor.height >= ceiling) return false
    const head = headOf(doc, stair, tidy(floor.height - bottom))
    return head !== null && pointInPolygon(head, floorOutline(floor))
  })
  return fits.map((floor) => tidy(floor.height - bottom))
}

/** The climb to the highest platform under the stair's head. Undefined when the head lands on none. */
export function landingClimb(doc: HouseDoc, stair: Standing): number | undefined {
  const climbs = climbsUnderHead(doc, stair)
  return climbs.length > 0 ? Math.max(...climbs) : undefined
}

/**
 * Whether the stair's top is the floor of the level above: then it cuts a hole there and gets a hole railing. A stair
 * that ends short of it, or with no level above, cuts nothing.
 */
export function reachesAbove(doc: HouseDoc, stair: Stair): boolean {
  const above = levelAbove(doc, stair.levelId)
  if (!above) return false
  const top = levelBase(doc, stair.levelId) + bottomOf(stair) + stairRise(doc, stair)
  return Math.abs(top - levelBase(doc, above.id)) < REACH
}

/**
 * The stair as placed or moved: its bottom is the height of the highest platform under its foot (left out when 0),
 * and its climb is set to reach a platform under its head (left out when there is none). Any climb it had is
 * worked out again, so a stair that is moved off a platform goes back to the floor above.
 */
export function withStanding<T extends Standing & Pick<Stair, 'climb'>>(doc: HouseDoc, stair: T): T {
  const next: T = { ...stair }
  delete next.base
  delete next.climb
  const foot = platformsAt(doc, stair.levelId, stair.at)
  if (foot.length > 0) {
    const base = tidy(Math.max(...foot.map((floor) => floor.height)))
    if (base > 0) next.base = base
  }
  const climb = landingClimb(doc, next)
  if (climb !== undefined) next.climb = climb
  return next
}

/** How high a stair stands once placed or moved (withStanding), as stairRise reads it. */
export function standingRise(doc: HouseDoc, stair: Parameters<typeof withStanding>[1]): number {
  return stairRise(doc, withStanding(doc, stair) as Stair)
}
