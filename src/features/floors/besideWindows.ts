// v56 (SPEC v56 rule 6): where a floor lies on both sides of an opening that goes on through its storey's floor, the wall that
// carries the opening is to the floors as any other: a room's floor runs on to the wall's far face and the floor out there meets it,
// so that no slit is left beside the glass. Along the rest of the opening every floor stops at the wall's face. Pure.
import { pointInPolygon } from '../../core/geometry'
import { wallRisesInto } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { isPublished, restOf } from '../../core/untouched'
import { viewNow } from '../../core/view'
import { standingOf, throughPieces, type Carrier } from '../openings/runs'
import { bodyAlong, windowsThroughFloor, type ThroughWindow } from '../openings/throughWindows'
import { arcLength, pointAt } from '../walls/arc'
import { roomsFor } from '../walls/useRooms'
import { alongStations } from '../walls/wallMath'
import { bodiesRest, terraces } from './besideWalls'
import { floorOutline } from './floorOutline'
import { grownOutline } from './flush'
import { risingInto, stairHoles, voidHoles } from './slab'

/** What a level's floors stop at beside the walls and openings that go on up through them. */
export interface Held {
  /** the walls rising into the level (risingInto) */
  rising: readonly Wall[]
  /** the pieces of wall that openings run up out of into it (throughPieces) */
  through: readonly Wall[]
  /** the openings through its floor (windowsThroughFloor) */
  windows: readonly ThroughWindow[]
  /** where all of it lies, as text; '' for a level no opening goes up into */
  key: string
}

/** how far past a wall's face a floor is looked for */
const PAST_FACE = 0.01
/** a stretch shorter than this is not told from what lies beside it */
const LEAST = 0.01

type Stretch = [from: number, to: number]

const heldOf = new WeakMap<HouseDoc, Map<Id, Held>>()

/** What this level's floors stop at, less the stretches of its openings with a floor on both sides. */
export function heldAt(doc: HouseDoc, levelId: Id): Held {
  // A working copy may change between two reads.
  if (!isPublished(doc)) return workOut(doc, levelId)
  let levels = heldOf.get(doc)
  if (!levels) heldOf.set(doc, (levels = new Map()))
  let held = levels.get(levelId)
  if (!held) levels.set(levelId, (held = workOut(doc, levelId)))
  return held
}

const rests = new WeakMap<object, Map<string, object>>()

/** What stands for each house asked about, told by `standsFor` and by what its floors stop at. */
const heldRest = (standsFor: (doc: HouseDoc) => object) => {
  const restsOf = new WeakMap<HouseDoc, { house: object; rest: object }>()
  return (doc: HouseDoc): object => {
    const house = standsFor(doc)
    const last = restsOf.get(doc)
    if (last?.house === house) return last.rest
    const rest = restWith(house, doc)
    restsOf.set(doc, { house, rest })
    return rest
  }
}

/**
 * What stands for a house where its floors' outlines are kept: one object while restOf is the same, and another when a stair's hole
 * takes the floor beside such an opening away, or gives it back. A doc must not be changed in place once asked (as fit's `remembered`).
 */
export const floorsRest = heldRest(restOf)

/** v57: the same where the rooms' slabs are kept, which read of a house only what its walls' bodies do: one object while bodiesRest is the same. */
export const slabsRest = heldRest(bodiesRest)

function restWith(house: object, doc: HouseDoc): object {
  const key = doc.levels.map(({ id }) => heldAt(doc, id).key).join('|')
  let known = rests.get(house)
  if (!known) rests.set(house, (known = new Map()))
  let rest = known.get(key)
  if (!rest) known.set(key, (rest = {}))
  return rest
}

function workOut(doc: HouseDoc, levelId: Id): Held {
  const whole: Held = { rising: risingInto(doc, levelId), through: throughPieces(doc, levelId), windows: windowsThroughFloor(doc, levelId), key: '' }
  if (!whole.windows.length) return whole
  const floors = floorsAt(doc, levelId, whole)
  const shared = new Map<Id, Stretch[]>()
  const left = whole.windows.map((window) => {
    const pieces = carriersAt(doc, levelId, window.opening).map(({ wall, from, to }) => {
      const span: Stretch = [Math.max(0, from), Math.min(arcLength(wall), to)]
      const both = floored(floors, wall, span)
      if (both.length) shared.set(wall.id, [...(shared.get(wall.id) ?? []), ...both])
      return { wall, both, rest: less(span, both) }
    })
    return { window, pieces, body: pieces.some(({ both }) => both.length) ? pieces.flatMap(({ wall, rest }) => rest.flatMap(([from, to]) => bodyAlong(wall, from, to))) : window.body }
  })
  const key = JSON.stringify(left.map(({ window, body }) => [window.opening, body]))
  if (!shared.size) return { ...whole, key }
  // The pieces throughPieces gives, by their names.
  const cut = new Map(left.flatMap(({ window, pieces }) => pieces.filter(({ both }) => both.length).map(({ wall, rest }) => [`${wall.id}:${window.opening}`, rest.flatMap(([from, to]) => straight(wall, from, to))])))
  return {
    rising: whole.rising.flatMap((wall) => (shared.has(wall.id) ? less([0, arcLength(wall)], shared.get(wall.id)!).flatMap(([from, to]) => straight(wall, from, to)) : [wall])),
    through: whole.through.flatMap((piece) => cut.get(piece.id) ?? [piece]),
    windows: left.flatMap(({ window, body }) => (body.length ? [{ ...window, body }] : [])),
    key,
  }
}

/** The stretches of wall that carry an opening up through this level's floor: of the storey below, or rising past it. */
function carriersAt(doc: HouseDoc, levelId: Id, opening: Id): Carrier[] {
  const { carriers } = standingOf(doc, doc.openings[opening])
  const upper = carriers.find(({ wall, storey }) => storey > 0 && wall.levelId === levelId)?.storey
  return carriers.filter(({ wall, storey }) => storey === (upper ?? 0) - 1 || wallRisesInto(doc, wall, levelId))
}

/** A floor on the plan: its outline and what is open in it. */
interface Lying {
  outline: readonly Vec2[]
  holes: readonly (readonly Vec2[])[]
}

/**
 * What a level's floor is made of, as far as it may lie by one of these openings: its rooms', the floors drawn flat on it, and the
 * flat roofs of the level below as high as it. The drawn ones as they are where no opening has a floor on both sides (`held`), which
 * is all the same past the wall's face. Not a platform: it stands on the level with nothing under it, so a floor carried on to it
 * would stand out in front of the glass, seen from below.
 */
function floorsAt(doc: HouseDoc, levelId: Id, held: Held): Lying[] {
  const view = viewNow(doc)
  const stairs = stairHoles(doc, levelId)
  const holes = [...stairs, ...voidHoles(doc, levelId)]
  const boxes = held.windows.map(({ body }) => boxOf(body.flat()))
  const near = (outline: readonly Vec2[]) => boxes.some((box) => meet(box, boxOf(outline)))
  return [
    ...roomsFor(doc, levelId).map(({ polygon }) => ({ outline: polygon, holes })),
    ...Object.values(view.floors)
      .filter((floor) => floor.levelId === levelId && floor.height === 0 && floor.nodes.length >= 3 && !isHidden(view, 'floor', floor) && near(floorOutline(floor)))
      .map((floor) => ({ outline: grownOutline(view, floor, held), holes: stairs })),
    ...terraces(view, levelId).map((outline) => ({ outline, holes: [] })),
  ]
}

/** The stretches of this one, in metres along the wall, with a floor just past both faces of the wall. */
function floored(floors: readonly Lying[], wall: Wall, [from, to]: Stretch): Stretch[] {
  const stations = alongStations(wall, from, to)
  const lies = (p: Vec2) => floors.some(({ outline, holes }) => pointInPolygon(p, outline) && !holes.some((hole) => pointInPolygon(p, hole)))
  const rings = floors.flatMap(({ outline, holes }) => [outline, ...holes])
  const found: Stretch[] = []
  bodyAlong(wall, from, to, PAST_FACE).forEach(([a, b, c, d], i) => {
    const cuts = [0, 1, ...[[a, b], [d, c]].flatMap(([p, q]) => rings.flatMap((ring) => crossings(ring, p, q)))].sort((s, t) => s - t)
    const at = (t: number) => stations[i] + (stations[i + 1] - stations[i]) * t
    cuts.slice(1).forEach((t, k) => {
      const middle = (cuts[k] + t) / 2
      if (t - cuts[k] < 1e-9 || !lies(between(a, b, middle)) || !lies(between(d, c, middle))) return
      const last = found.at(-1)
      if (last && at(cuts[k]) - last[1] <= LEAST) last[1] = at(t)
      else found.push([at(cuts[k]), at(t)])
    })
  })
  // To its very ends where only a hair is left.
  return found.filter(([s, t]) => t - s > LEAST).map(([s, t]) => [s - from <= LEAST ? from : s, to - t <= LEAST ? to : t])
}

/** Where the outline crosses p→q, as fractions of it. */
function crossings(ring: readonly Vec2[], p: Vec2, q: Vec2): number[] {
  const [dx, dz] = [q.x - p.x, q.z - p.z]
  // How far left of p→q a point lies, times its length.
  const side = (r: Vec2) => dx * (r.z - p.z) - dz * (r.x - p.x)
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [s, t] = [side(a), side(b)]
    if (s > 0 === t > 0) return []
    const c = between(a, b, s / (s - t))
    const along = ((c.x - p.x) * dx + (c.z - p.z) * dz) / (dx * dx + dz * dz)
    return along > 0 && along < 1 ? [along] : []
  })
}

/** What is left of a stretch without these, given in any order and not overlapping. */
function less([from, to]: Stretch, taken: readonly Stretch[]): Stretch[] {
  const ends = [from, ...[...taken].sort((a, b) => a[0] - b[0]).flat(), to]
  return ends.flatMap((s, i): Stretch[] => (i % 2 === 0 && ends[i + 1] - s > LEAST ? [[s, ends[i + 1]]] : []))
}

/** A stretch of wall as straight walls, between the places a curved one is drawn from: so a room's edges along it lie in line with them. */
function straight(wall: Wall, from: number, to: number): Wall[] {
  const points = alongStations(wall, from, to).map((s) => pointAt(wall, s))
  return points.slice(1).map((b, i) => ({ ...wall, a: points[i], b, bulge: 0 }))
}

const between = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })

type Box = [minX: number, minZ: number, maxX: number, maxZ: number]
const boxOf = (points: readonly Vec2[]): Box =>
  points.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.z), Math.max(b[2], p.x), Math.max(b[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])
/** the boxes come within half a metre of each other: more than a floor's edge is ever carried out to a wall's face */
const NEAR = 0.5
const meet = (a: Box, b: Box) => a[0] <= b[2] + NEAR && b[0] <= a[2] + NEAR && a[1] <= b[3] + NEAR && b[1] <= a[3] + NEAR
