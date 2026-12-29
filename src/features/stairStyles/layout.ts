// v55 (SPEC v55 rule 19): a styled stair and the railing round its hole laid out together, so that what stands at the stair's
// head, and wherever else the two meet, is worked out once and stands there once: the stair owns it, the railing leaves it out.
// StairParts draws the one half, voids/RailingMeshes the other; both ask here.
import { byList } from '../../core/byList'
import { AUTO_FLOOR_Y, RAILING_HEIGHT } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { bottomOf, levelAbove, levelBase, stairRise, wallsOnLevel, wallTop } from '../../core/levels'
import { shapeOutline } from '../../core/openingShape'
import { stairDirection, stairFootprint, stairPlan, type StairPlan } from '../../core/stairs'
import type { HouseDoc, Railing as PlacedRailing, Stair, StairStyle, Vec2, Void, Wall } from '../../core/types'
import { restOf } from '../../core/untouched'
import { virtualOf } from '../../core/virtual'
import { floorOutline } from '../floors/floorOutline'
import { holesOf } from '../openings/runs'
import type { OpenSides } from '../stairs/handrails'
import { reachesAbove } from '../stairs/landing'
import { openSides } from '../stairs/openSides'
import { bodyInFrame } from '../stairs/stairRules'
import { arcLength } from '../walls/arc'
import { curveRuns, runCurve, stairRuns, heldRuns, voidRuns, type Run } from '../voids/railing'
import { railingBlockers, type Blocker } from './blockers'
import { drawRailing, type Drawn } from './drawRailing'
import { addTracks, edgeBoards, trackOfNodes, tracksOf } from './holeLegs'
import { flightLength, type Railing, type WallBody } from './legs'
import { between, plus, wayTo, type P2, type Part } from './parts'
import { sizesOf } from './sizes'
import { bodyParts } from './stairBody'
import { flightShapes, stairLegs, type StairRailing } from './stairLegs'

export type StyledStair = Pick<Stair, 'at' | 'dir' | 'width'> & Partial<Pick<Stair, 'kind' | 'turn' | 'split' | 'bends' | 'handrail' | 'going' | 'style'>>

/** The style a stair is drawn in, or undefined for Plain, which a spiral always is (SPEC v55 rule 14). */
export const stairStyleOf = (stair: Pick<StyledStair, 'kind' | 'style'>): StairStyle | undefined => (stair.kind === 'spiral' ? undefined : stair.style)

/** What of the house a styled stair is laid out by, in its own frame: plain data, so that it can be compared as text. */
export interface StairSite {
  open?: OpenSides
  walls: WallBody[]
  hole: { runs: Run[]; boards: Run[]; way: 1 | -1; lift: number } | null
}

/** which side of a hole's edges, along them, the floor lies on (voids/railing guarded) */
const floorSide = (outline: readonly Vec2[]): 1 | -1 => (signedArea(outline) > 0 ? -1 : 1)

/** farther from the stair than this a wall is none of its business */
const NEAR = 0.6

function bodiesOf(doc: HouseDoc, walls: readonly Wall[], frame: Pick<Stair, 'at' | 'dir'>, zero: number, round?: readonly Vec2[]): WallBody[] {
  const [xs, zs] = [round?.map((p) => p.x) ?? [], round?.map((p) => p.z) ?? []]
  const near = (quad: readonly Vec2[]) =>
    !round || !(Math.min(...quad.map((p) => p.x)) > Math.max(...xs) + NEAR || Math.max(...quad.map((p) => p.x)) < Math.min(...xs) - NEAR || Math.min(...quad.map((p) => p.z)) > Math.max(...zs) + NEAR || Math.max(...quad.map((p) => p.z)) < Math.min(...zs) - NEAR)
  return walls.flatMap((wall) => {
    const foot = levelBase(doc, wall.levelId) - zero
    const bottom = foot + bottomOf(wall)
    const quads = bodyInFrame(wall, frame)
    return quads.flatMap((quad, i): WallBody[] => {
      if (!near(quad)) return []
      // The openings it has here, its piece of one that began on another wall too; those farther off are none of the railing's business.
      const [start, end, , back] = quad
      const [length, way] = [between(start, end), wayTo(start, end)]
      const from = (arcLength(wall) * i) / quads.length
      const holes = holesOf(doc, wall.id).flatMap((hole): P2[][] => {
        const middle = hole.offset - from
        const [x0, x1] = [Math.max(0, middle - hole.width / 2), Math.min(length, middle + hole.width / 2)]
        if (x1 <= x0 || !near([plus(start, way, x0), plus(start, way, x1), plus(back, way, x1), plus(back, way, x0)])) return []
        return [shapeOutline(hole).map(({ x, z }) => ({ x: middle + x, z: bottom + hole.sill + z }))]
      })
      return [{ quad, bottom, top: foot + wallTop(doc, wall), ...(holes.length > 0 ? { holes } : {}) }]
    })
  })
}

const sites = new WeakMap<object, Map<Stair['id'], (list: readonly unknown[], view: HouseDoc, stair: Stair) => StairSite>>()

/**
 * What the house round a stair says of it; `view`: the house as shown, or as stored. Worked out once for the stair, its railing
 * upstairs and Walk, which share the answer: it is only ever read. By what the stair says, not by which object it is, so one held
 * elsewhere than it is stored has an answer of its own; and kept by the other stairs and all of the house but its railings, which
 * it does not read. In the change of a stair what draws it first asks for it as it was, and that is still there.
 */
export function stairSite(view: HouseDoc, stair: Stair): StairSite {
  const rest = restOf(view)
  let known = sites.get(rest)
  if (!known) sites.set(rest, (known = new Map()))
  let site = known.get(stair.id)
  if (!site) known.set(stair.id, (site = byList((_, house: HouseDoc, one: Stair) => siteOf(house, one), 4)))
  return site([JSON.stringify(stair), ...Object.values(view.stairs).filter(({ id }) => id !== stair.id)], view, stair)
}

function siteOf(view: HouseDoc, stair: Stair): StairSite {
  const rise = stairRise(view, stair)
  const zero = levelBase(view, stair.levelId) + bottomOf(stair)
  const above = levelAbove(view, stair.levelId)
  const outline = stairPlan(stair, rise).outline.map(({ f, s }) => ({ x: f, z: s }))
  const walls = bodiesOf(view, [...wallsOnLevel(view, stair.levelId), ...(above ? wallsOnLevel(view, above.id) : [])], stair, zero, outline)
  const open = stair.handrail ? openSides(view, stair) : undefined
  if (!above || !reachesAbove(view, stair)) return { open, walls, hole: null }
  // A repeat's copies cut no holes, so nothing upstairs is theirs.
  const stored = { ...view, stairs: Object.fromEntries(Object.entries(view.stairs).filter(([id]) => !virtualOf(id))) }
  const runs = virtualOf(stair.id) ? [] : stairRuns(stored, stair)
  const below = wallsOnLevel(view, stair.levelId)
  const local = ([a, b, bulge]: Run): Run => (bulge === undefined ? [toFrame(stair, a), toFrame(stair, b)] : [toFrame(stair, a), toFrame(stair, b), bulge])
  return {
    open,
    walls,
    hole: { runs: runs.map(local), boards: runs.flatMap((run) => curveRuns(runCurve(run), below)).map(local), way: floorSide(stairFootprint(stair, rise)), lift: AUTO_FLOOR_Y },
  }
}

/** A point of the house in the stair's frame: x the way it climbs, z to the climber's right. */
function toFrame({ at, dir }: Pick<Stair, 'at' | 'dir'>, p: Vec2): Vec2 {
  const along = stairDirection(dir)
  const [dx, dz] = [p.x - at.x, p.z - at.z]
  return { x: dx * along.x + dz * along.z, z: -dx * along.z + dz * along.x }
}

const NOWHERE: StairSite = { walls: [], hole: null }

/** A styled stair's railing, its own and the one round its hole, as legs and joints. */
export function stairRailing(stair: StyledStair & { style: StairStyle }, plan: StairPlan, height: number, site: StairSite = NOWHERE): StairRailing {
  const sizes = sizesOf(stair.style, stair.width)
  const railing = stairLegs(plan, stair.handrail, site.open, site.walls, sizes)
  if (site.hole) {
    const last = flightShapes(plan)[plan.flights.length - 1]
    const wayOut = { at: plus(last.at, last.along, flightLength(last)), along: last.along, half: plan.width / 2, sizes }
    addTracks(railing, tracksOf(site.hole.runs), site.hole.way, height, RAILING_HEIGHT, site.walls, sizesOf(stair.style), wayOut)
  }
  return railing
}

/**
 * Every part of a styled stair (`stair`), those of them that are its handrails (`rails`), and the railing round its hole
 * (`hole`), all measured from the stair's foot.
 */
export function stairLayout(stair: StyledStair & { style: StairStyle }, height: number, site: StairSite = NOWHERE): Drawn & { rails: Part[] } {
  const sizes = sizesOf(stair.style, stair.width)
  const plan = stairPlan({ ...stair, going: stair.going }, height)
  const railing = stairRailing(stair, plan, height, site)
  const drawn = drawRailing(railing, (owner) => (owner === 'stair' ? sizes : sizesOf(stair.style)))
  const rails = [...drawn.stair]
  drawn.stair.push(...bodyParts(plan, railing.marks, sizes, { lift: site.hole?.lift ?? 0 }))
  if (site.hole) drawn.hole.push(...edgeBoards(tracksOf(site.hole.boards), site.hole.way, height, site.hole.lift))
  return { ...drawn, rails }
}

/** What of a styled stair's railing stops the walker, in the stair's own frame. */
export function stairBlockers(view: HouseDoc, stair: Stair & { style: StairStyle }): Blocker[] {
  const height = stairRise(view, stair)
  const [own, hole] = [sizesOf(stair.style, stair.width), sizesOf(stair.style)]
  return railingBlockers(stairRailing(stair, stairPlan(stair, height), height, stairSite(view, stair)), (owner) => (owner === 'stair' ? own : hole))
}

/** What the house says of a drawn opening's railing. */
export interface VoidSite {
  runs: Run[]
  boards: Run[]
  way: 1 | -1
  walls: WallBody[]
}
const WORLD = { at: { x: 0, z: 0 }, dir: 0 } as const

export function voidSite(doc: HouseDoc, shape: Void): VoidSite {
  const outline = floorOutline(shape)
  const runs = voidRuns(doc, shape)
  const index = doc.levels.findIndex((level) => level.id === shape.levelId)
  const below = index > 0 ? wallsOnLevel(doc, doc.levels[index - 1].id) : []
  return {
    runs,
    boards: runs.flatMap((run) => curveRuns(runCurve(run), below)),
    way: floorSide(outline),
    walls: bodiesOf(doc, wallsOnLevel(doc, shape.levelId), WORLD, levelBase(doc, shape.levelId), outline),
  }
}

/** v57 (SPEC v57 rule 8): of one that waits to be placed, with the walls that come with it. */
export const heldVoidSite = (shape: Void, walls: readonly Wall[]): VoidSite => {
  const runs = heldRuns(shape, walls)
  return { runs, boards: runs, way: floorSide(floorOutline(shape)), walls: [] }
}

/** The railing round a drawn opening, measured from its level's floor. */
export function voidLayout(style: StairStyle, { runs, boards, way, walls }: VoidSite): Part[] {
  const railing: Railing = { legs: [], joints: [] }
  const sizes = sizesOf(style)
  addTracks(railing, tracksOf(runs), way, 0, RAILING_HEIGHT, walls, sizes)
  return [...drawRailing(railing, () => sizes).hole, ...edgeBoards(tracksOf(boards), way, 0, AUTO_FLOOR_Y)]
}

/** The walls a railing on its own may end at, measured from its foot. */
export function railingWallsNear(doc: HouseDoc, railing: Pick<PlacedRailing, 'levelId' | 'nodes' | 'base'>): WallBody[] {
  return bodiesOf(doc, wallsOnLevel(doc, railing.levelId), WORLD, levelBase(doc, railing.levelId) + bottomOf(railing), railing.nodes)
}

/** A railing on its own, measured from its foot. */
export function railingLayout(style: StairStyle, { nodes, height }: Pick<PlacedRailing, 'nodes' | 'height'>, walls: readonly WallBody[]): Part[] {
  const railing: Railing = { legs: [], joints: [] }
  const sizes = sizesOf(style)
  const track = trackOfNodes(nodes)
  if (!track) return []
  addTracks(railing, [track], 0, 0, height, walls, sizes)
  return drawRailing(railing, () => sizes).hole
}
