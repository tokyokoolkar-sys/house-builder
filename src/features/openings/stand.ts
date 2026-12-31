// v44 (SPEC v44 rules 3, 4): why an opening may not stand where it is asked to stand, or where a later change left it.
// Read from where it stands (runs.ts): along its run, up through floors, and beside the other openings on its walls.
import { OPENING_END_MARGIN } from '../../core/constants'
import { bottomOf, levelName } from '../../core/levels'
import type { HouseDoc, Id, Opening } from '../../core/types'
import { cornerEndAt, endsAtCorners } from './cornerEnd'
import { isGlassDoor, shownMetres } from './limit'
import { askingAll, carriersOn, crosses, jointAt, runEnds, standingOf, type Carrier, type Standing, type Stop } from './runs'

export const ONLY_RECT_CROSSES = 'Only a rectangle can cross a joint'
export const PARTS_DIFFER = 'The wall parts differ in thickness'
export const WALL_MEETS = 'A wall meets it there'
export const NOT_LEVEL = 'The wall parts stand at different heights'
export const IN_FLOOR = "It can't end inside the floor"
export const NO_WALL = 'No wall under part of it'
export const TOO_CLOSE = 'Too close to the wall end'
export const OVERLAPS = 'Overlaps another opening'
/** what a wall edit says when it would end a wall on an opening (v8's split inside an opening) */
export const CROSSES_OPENING = "Walls can't cross a door or window"

/** Float noise allowed at the edges, so a span that lands exactly on a limit counts as inside. */
const EPSILON = 1e-9
/** v16: how far an opening may stand past a corner end and still end there (SPEC v16 rule 9: 1 mm) */
const CORNER_SLACK = 0.001

/** What a run's stop says, or `otherwise` for a bend, a free end or a run closing on itself. */
const stopText = (stop: Stop, otherwise: string): string => (stop === 'third' ? WALL_MEETS : stop === 'body' ? PARTS_DIFFER : stop === 'bottom' ? NOT_LEVEL : otherwise)

/**
 * Why the span runs past end `i` of its run: an arch or a round opening over a joint it could otherwise cross (SPEC v44
 * rule 3b), else what stopped the run there; `otherwise` for a bend, a free end or the run closing on itself.
 */
function pastText(doc: HouseDoc, opening: Opening, standing: Standing, i: 0 | 1, otherwise: string): string {
  const { wall, end } = runEnds(standing.runs[0])[i]
  if (!crosses(opening) && jointAt(doc, wall, end).kind === 'on') return ONLY_RECT_CROSSES
  return stopText(standing.past[i] ?? 'free', otherwise)
}

/** Why the span may not end where it does along its run (SPEC v44 rule 3c), or null. */
function alongProblem(doc: HouseDoc, opening: Opening, standing: Standing): string | null {
  const ends = runEnds(standing.runs[0])
  for (const i of [0, 1] as const) {
    const { wall, end } = ends[i]
    // v16: rect glass or a bare hole may run right up to a corner end (SPEC v16 rule 11), to the millimetre.
    const margin = endsAtCorners(opening) && cornerEndAt(doc, wall.id, end) ? -CORNER_SLACK : OPENING_END_MARGIN
    if (standing.inside[i] >= margin - EPSILON) continue
    return standing.past[i] ? pastText(doc, opening, standing, i, TOO_CLOSE) : TOO_CLOSE
  }
  return null
}

/** Whether two openings share any of a wall they both cut (SPEC v44 rule 3e): along it and in height; touching is fine. */
function overlapProblem(doc: HouseDoc, opening: Opening, standing: Standing, ignoreId?: Id): string | null {
  const byWall = carriersOn(doc)
  for (const own of standing.carriers) {
    for (const other of byWall.get(own.wall.id) ?? []) {
      if (other.hole.id === opening.id || other.hole.id === ignoreId) continue
      if (!(own.from < other.to - EPSILON && other.from < own.to - EPSILON)) continue
      const [p, q] = [own.hole, other.hole]
      if (p.sill < q.sill + q.height - EPSILON && q.sill < p.sill + p.height - EPSILON) return OVERLAPS
    }
  }
  return null
}

/**
 * Why `opening` may not stand where it is (SPEC v44 rule 3, after the size rules): along its run, inside a floor, or
 * over another opening. `ignoreId` is the opening being changed, which must not block itself.
 */
export function placeProblem(doc: HouseDoc, opening: Opening, ignoreId?: Id): string | null {
  const standing = standingOf(doc, opening)
  return alongProblem(doc, opening, standing) ?? (standing.inFloor ? IN_FLOOR : null) ?? overlapProblem(doc, opening, standing, ignoreId)
}

/** The highest `opening` may reach where it is, in metres from its wall's bottom (SPEC v44 rule 3d). */
export const topLimitOf = (doc: HouseDoc, opening: Opening): number => standingOf(doc, opening).topLimit

/**
 * v44 (SPEC v44 E2): the highest its head may be raised to, from its wall's bottom: up through every floor its walls
 * pass up through (rule 3d), to the top of the highest; its own storey's top for a door or a shape. The head arrow
 * goes this far.
 */
export const reachOf = (doc: HouseDoc, opening: Opening): number => topLimitOf(doc, { ...opening, height: 1000 })

/**
 * The limit an opening already stands above, or null. A later change (a lower wall) can leave one
 * there: it is not refused, only shown in red until an edit brings it down. v44: its top on the highest storey it
 * reaches (SPEC v44 rule 3d).
 */
export function overLimit(doc: HouseDoc, opening: Opening): number | null {
  if (!doc.walls[opening.wallId]) return null
  const limit = topLimitOf(doc, opening)
  return opening.sill + opening.height > limit + 1e-6 ? limit : null
}

/** What the card warns of when the opening stands above its limit, or null. */
export function overLimitText(doc: HouseDoc, opening: Opening): string | null {
  const limit = overLimit(doc, opening)
  return limit === null ? null : `Too tall here: lower it to ${shownMetres(limit)} m`
}

/**
 * Why a placed opening no longer stands (SPEC v44 rule 4): only what leaves it without wall, never a margin or an
 * overlap. Null when it stands.
 */
export function standingProblem(doc: HouseDoc, opening: Opening): string | null {
  // Gone, or anchored on a wall above after the one under it went (its sill below that wall's floor).
  if (!doc.walls[opening.wallId] || opening.sill < -1e-6) return NO_WALL
  const standing = standingOf(doc, opening)
  for (const i of [0, 1] as const) if (standing.past[i]) return pastText(doc, opening, standing, i, NO_WALL)
  if (standing.inFloor) return IN_FLOOR
  return overLimitText(doc, opening)
}

/** v44: the placed openings drawn red (SPEC v44 rule 4), all at once, read once per document. */
const problemsCache = new WeakMap<Map<Id, unknown>, Set<Id>>()
export function standingProblems(doc: HouseDoc): Set<Id> {
  // The carriers map is the document's reading (runs.ts): a new one whenever an entry changed.
  const key = carriersOn(doc)
  const cached = problemsCache.get(key)
  if (cached) return cached
  const found = new Set(askingAll(doc, () => Object.values(doc.openings).flatMap((opening) => (standingProblem(doc, opening) ? [opening.id] : []))))
  problemsCache.set(key, found)
  return found
}

/** How a toast names an opening by what fills it. */
const OPENING_NAMES: Record<Opening['fill'], string> = { door: 'A door', doubleDoor: 'A double door', glass: 'A window', none: 'An opening' }
export const nameInToast = (doc: HouseDoc, opening: Opening): string => (isGlassDoor(doc, opening) ? 'A glass door' : OPENING_NAMES[opening.fill])

/**
 * v44 (SPEC v44 F7): an opening that stood in `before` and would not in `after`, and why; null when there is none. An
 * edit of walls or levels that gives one is refused (one already red before does not count).
 */
export function newlyBroken(
  before: HouseDoc,
  after: HouseDoc,
  /** which problems count; all, left out */
  counts: (problem: string) => boolean = () => true,
): { opening: Opening; problem: string } | null {
  const was = standingProblems(before)
  return askingAll(after, () => {
    for (const opening of Object.values(after.openings)) {
      if (!before.openings[opening.id] || was.has(opening.id)) continue
      const problem = standingProblem(after, opening)
      if (problem && counts(problem)) return { opening, problem }
    }
    return null
  })
}

/**
 * v44 (SPEC v44 F7): an opening a level edit would carry up into a storey it did not reach, through a floor that came
 * down to it: refused as an opening too tall for its wall always was, not cut silently into the room above.
 */
export function newlyThrough(before: HouseDoc, after: HouseDoc): Opening | null {
  const highest = (doc: HouseDoc, opening: Opening) => Math.max(0, ...standingOf(doc, opening).carriers.map((c) => c.storey))
  return askingAll(after, () => {
    for (const opening of Object.values(after.openings)) {
      const was = before.openings[opening.id]
      if (was && highest(after, opening) > highest(before, was)) return opening
    }
    return null
  })
}

/** What a toast says of an opening too tall for its wall: as "lower it first" always said. */
export function reachesText(after: HouseDoc, opening: Opening): string {
  const wall = after.walls[opening.wallId]
  const top = Math.round(((wall ? bottomOf(wall) : 0) + opening.sill + opening.height) * 1e6) / 1e6
  return `An opening on ${wall ? levelName(after, wall.levelId) : 'its level'} reaches ${top.toFixed(1)} m; lower it first`
}

/** What a toast says when an edit would leave `broken` (newlyBroken) no longer standing in `after`. */
export function brokenText(after: HouseDoc, { opening, problem }: { opening: Opening; problem: string }): string {
  // As a split inside an opening always said.
  if (problem === WALL_MEETS || problem === ONLY_RECT_CROSSES) return CROSSES_OPENING
  if (problem.startsWith('Too tall') && after.walls[opening.wallId]) return reachesText(after, opening)
  return `${nameInToast(after, opening)} there would not stand: ${problem.charAt(0).toLowerCase()}${problem.slice(1)}`
}

/**
 * v44 (SPEC v44 F7): the openings whose wall an edit took away (deleting walls, a level). Each goes only when no wall
 * it stood on is left; one that keeps a wall is anchored again on what is left, on its own storey first and then the
 * nearest its centre (SPEC v44 rule 5), and is drawn red where part of it lost its wall (rule 4). `before` is the
 * house before the edit; `doc` after it, changed in place.
 */
export function keepOpenings(before: HouseDoc, doc: HouseDoc): void {
  for (const opening of Object.values(doc.openings)) {
    const was = before.openings[opening.id]
    const carried = was ? standingOf(before, was).carriers : []
    // Only an opening this edit took a wall from: one it left alone stays as it is, red or not.
    if (Object.hasOwn(doc.walls, opening.wallId) && carried.every((c) => Object.hasOwn(doc.walls, c.wall.id))) continue
    // Kept as it is while its own wall is left and still carries some of it.
    if (Object.hasOwn(doc.walls, opening.wallId) && carried.some((c) => c.wall.id === opening.wallId)) continue
    const left = carried.filter((c) => Object.hasOwn(doc.walls, c.wall.id))
    if (left.length === 0) {
      delete doc.openings[opening.id]
      continue
    }
    const away = (c: Carrier) => c.storey * 1e6 + Math.max(0, c.from - c.hole.offset, c.hole.offset - c.to)
    const [anchor] = [...left].sort((p, q) => away(p) - away(q))
    doc.openings[opening.id] = { ...anchor.hole }
  }
}
