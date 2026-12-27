// What the walker meets (SPEC v14 rule 10), worked out from the house as shown: the bodies that stop it and the
// surfaces it stands on, each a flat area on the plan between two heights in world metres. Hidden objects are left out
// (rule 16): they neither show nor stop. Everything is read from the code that draws the house, so the walker meets
// exactly what is on screen.
import { AUTO_FLOOR_Y, GROUND_LEVEL_ID, HANDRAIL_HEIGHT, LOT_DEPTH, RAILING_HEIGHT, SLAB_THICKNESS, STEP_UP, STAIR_POST_RADIUS, STAIR_SPIRAL_STEP, WALKER_HEIGHT } from '../../core/constants'
import { bottomOf, hangsOver, levelBase, levelIndex, levelTop, stairRise } from '../../core/levels'
import { isBent, stairPlan, stairPoint, type StairLocal } from '../../core/stairs'
import type { Column, Dormer, FreeShape, HouseDoc, Opening, Stair, Step3, Vec2, Wall } from '../../core/types'
import { pointInPolygon } from '../../core/geometry'
import { houseView } from '../../core/view'
import { isHidden } from '../../core/visibility'
import { wallSides } from '../../core/wallFaces'
import { drawnOutline } from '../../features/floors/flush'
import { pitsOf } from '../../features/floors/groundPits'
import { lotSquare } from '../../core/lot'
import { glassRoom, roomWalls, slabHoles, slabOutline, stairHoles, tallInto } from '../../features/floors/slab'
import { instancedCopies } from '../../features/repeat/expand'
import { isFlat, isSloped, laidOutline, slopeSolid } from '../../features/shapes/flat'
import { shapeCorners } from '../../features/shapes/geometry'
import { LANDING_DEPTH, TREAD_THICKNESS, flightTreads } from '../../features/stairs/stairGeometry'
import { HANDRAIL_SECTION, stairRails } from '../../features/stairs/handrails'
import { openSides } from '../../features/stairs/openSides'
import { stairBlockers, stairStyleOf } from '../../features/stairStyles/layout'
import { railingWalls } from '../../features/railings/railingGeometry'
import { RAIL_WIDTH, runPieces, stairRuns, voidRuns, type Run } from '../../features/voids/railing'
import { isMounted } from '../../features/furniture/furnitureKinds'
import { furnitureCorners, furnitureFoot, stemCorners } from '../../features/furniture/furniturePose'
import { treeStems } from '../../features/furniture/plants'
import { layerWalkerBoxes } from '../../features/facade/wrap/wrapWalker'
import { leftNormalAt, pointAt } from '../../features/walls/arc'
import { wallPrisms, type OpenEnd } from '../../features/walls/footprint'
import { cornerPairs } from '../../features/openings/corner'
import { ownStoreyHolesOn } from '../../features/openings/runs'
import { glassFixed, openingShape, springing } from '../../core/openingShape'
import { wallBands } from '../../features/walls/joins'
import { raisedTop } from '../../features/walls/toRoof'
import { circleOf } from '../../features/roofs/outline'
import { drawnStyle } from '../../features/roofs/roofGeometry'
import { flatRoofOutline, roofSurfaces } from '../../features/roofs/surface'
import { DORMER_WALL, dormerParts, dormerPoint, fittedDormers, type DormerShape } from '../../features/roofs/dormers'
import { pitchedEdgeFaces } from '../../features/roofs/pitchedFaces'
import { eaveSupports } from '../../features/roofs/roofEdges'
import { roomsFor } from '../../features/walls/useRooms'
import { cutPrisms, cutSolid, isUpright, PLAIN, wallStrips, type CutPrism, type CutRule } from './cuts'
import { area, overlaps, ROOF_CELL, type Area } from './plan'

/** Something between two heights (world metres) over an area of the plan. */
export interface Solid extends Area {
  bottom: number
  top: number
  /**
   * v55 (SPEC v55 rule 13): a part of a stair that can pass over itself. Overhead it stops a body only where it hangs too
   * low over the ground there (walker.ts); anything else stops it by the height of its feet.
   */
  overItself?: true
}

/** sides of a round column or a stair post, seen from above */
const ROUND_SIDES = 16
/** how far beside a wall's face an opening looks for the floor it opens onto */
const FLOOR_PROBE = 0.1

const solid = (outline: readonly Vec2[], bottom: number, top: number, holes: readonly Vec2[][] = []): Solid => ({
  ...area(outline, holes),
  bottom,
  top,
})

/** The highest top under the point that is at most `below`, or -Infinity. */
export function topUnder(surfaces: readonly Solid[], p: Vec2, below: number, radius = 0): number {
  let best = -Infinity
  for (const surface of surfaces) {
    if (surface.top > below + 1e-9 || surface.top <= best) continue
    if (overlaps(surface, p, radius)) best = surface.top
  }
  return best
}

const ring = (centre: Vec2, radius: number): Vec2[] =>
  Array.from({ length: ROUND_SIDES }, (_, i) => {
    const angle = (i / ROUND_SIDES) * 2 * Math.PI
    return { x: centre.x + radius * Math.cos(angle), z: centre.z + radius * Math.sin(angle) }
  })

// Surfaces.

/**
 * The lot with the sunken floors' holes, each pit's own floor, drawn floors and platforms, and the slabs of upper levels,
 * less what cut shapes take out of them as the screen does: the lot and the pits are never cut; platforms and ground
 * floors take every cut they meet (useCutPlatform, useCutSheet); an upper level's flat floor and its rooms' slabs are
 * slabs (SlabMesh: slabCutters, read at the level's floor).
 */
function floorSurfaces(view: HouseDoc, cuts: readonly CutPrism[]): Solid[] {
  const cut = (outline: readonly Vec2[], bottom: number, top: number, holes: readonly Vec2[][], rule: CutRule) =>
    cutSolid(solid(outline, bottom, top, holes), cuts, rule)
  const pits = pitsOf(view)
  const out: Solid[] = [solid(lotSquare(view), -LOT_DEPTH, 0, pits.map((pit) => pit.outline))]
  // A pit's floor stays with the lot even when its floor is hidden: the hole is the ground's.
  for (const pit of pits) out.push(solid(pit.outline, -LOT_DEPTH, pit.depth))
  for (const floor of Object.values(view.floors)) {
    if (floor.height < 0 || isHidden(view, 'floor', floor)) continue
    const base = levelBase(view, floor.levelId)
    const upper = floor.levelId !== GROUND_LEVEL_ID
    // v24d: a drawn floor is cut only by the stairs below, as FloorMeshes draws it; a void leaves it whole.
    const holes = upper ? stairHoles(view, floor.levelId) : []
    const bottom = upper ? base - SLAB_THICKNESS : base
    const rule: CutRule = upper && floor.height === 0 ? { kind: 'slab', floor: base, top: base } : PLAIN
    out.push(...cut(drawnOutline(view, floor), bottom, base + floor.height, holes, rule))
  }
  for (const level of view.levels.slice(1)) {
    const base = levelBase(view, level.id)
    const holes = slabHoles(view, level.id)
    const tall = tallInto(view, level.id)
    for (const room of roomsFor(view, level.id)) {
      const rule: CutRule = { kind: 'slab', floor: base, top: base + AUTO_FLOOR_Y }
      out.push(...cut(slabOutline(room.polygon, tall, roomWalls(view, room.wallIds), glassRoom(view, level.id, room)), base - SLAB_THICKNESS, base, holes, rule))
    }
  }
  return out
}

/** One surface per tread and landing, laid out as StairParts draws them; a spiral's post stops the walker. Exported for tests. */
export function stairParts(view: HouseDoc, stair: Stair): { surfaces: Solid[]; blockers: Solid[] } {
  const rise = stairRise(view, stair)
  const plan = stairPlan(stair, rise)
  const base = levelBase(view, stair.levelId) + bottomOf(stair)
  const world = (points: StairLocal[]) => points.map((p) => stairPoint(stair, p))
  const surfaces: Solid[] = []
  const half = stair.width / 2
  // v15: a handrail stops the walker from its treads up to its top (rule 11). v26: as wide as it is drawn (0.04; it read
  // 0.05 before), so a 0.6 m flight with a rail each side leaves the 0.5 m walker the 0.51 m drawn between them.
  const handrails: Solid[] = []
  for (const flight of plan.flights) {
    // Along the flight from its foot, and across it: the flight's own frame, as FlightParts turns it.
    const across = { f: -flight.along.s, s: flight.along.f }
    const at = (along: number, side: number): StairLocal => ({
      f: flight.at.f + flight.along.f * along + across.f * side,
      s: flight.at.s + flight.along.s * along + across.s * side,
    })
    for (const { from, to, top } of flightTreads(flight)) {
      const tread = world([at(from, -half), at(to, -half), at(to, half), at(from, half)])
      surfaces.push(solid(tread, base + top - TREAD_THICKNESS, base + top))
    }
  }
  for (const { from, to, top } of plan.landings) {
    const corners = world([from, { f: to.f, s: from.s }, to, { f: from.f, s: to.s }])
    // The landing's top and the block under it, as StairParts draws them (SPEC V16): 0.24 m in all, as before.
    surfaces.push(solid(corners, base + top - TREAD_THICKNESS - LANDING_DEPTH, base + top))
  }
  // Each rail, piece by piece along its polyline, from the treads up to its point's height (rule 11); v55 (SPEC v55 rule 13):
  // the ones an "auto" handrail is drawn with too.
  // v55 (SPEC v55 rule 18): a styled stair's stand where its own rails, posts and walls do.
  const style = stairStyleOf(stair)
  if (style)
    for (const { outline, bottom, top } of stairBlockers(view, { ...stair, style })) handrails.push(solid(world(outline.map(({ x, z }) => ({ f: x, s: z }))), base + bottom, base + top))
  const open = !style && stair.handrail === 'auto' ? openSides(view, stair) : undefined
  for (const rail of style ? [] : stairRails(stair, plan, open)) {
    const h = HANDRAIL_SECTION / 2
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const [a, b] = [rail.points[i], rail.points[i + 1]]
      const length = Math.hypot(b.f - a.f, b.s - a.s) || 1
      const [nf, ns] = [((-(b.s - a.s)) / length) * h, ((b.f - a.f) / length) * h]
      // One box as long as a sloped rail hangs far below its upper end, over the head of whoever walks under that flight: a
      // stair that can pass over itself has one a step long. Any other keeps the one it had.
      const boxes = isBent(stair) && a.y !== b.y ? Math.max(1, Math.round(length / plan.flights[0].going)) : 1
      const along = (k: number) => (k === boxes ? b : { f: a.f + ((b.f - a.f) * k) / boxes, s: a.s + ((b.s - a.s) * k) / boxes, y: a.y + ((b.y - a.y) * k) / boxes })
      for (let k = 0; k < boxes; k++) {
        const [p, q] = [along(k), along(k + 1)]
        const quad = world([
          { f: p.f + nf, s: p.s + ns },
          { f: q.f + nf, s: q.s + ns },
          { f: q.f - nf, s: q.s - ns },
          { f: p.f - nf, s: p.s - ns },
        ])
        handrails.push(solid(quad, base + Math.min(p.y, q.y) - HANDRAIL_HEIGHT, base + Math.max(p.y, q.y)))
      }
    }
  }
  const blockers: Solid[] = [...handrails]
  if (plan.spiral) {
    const { post, radius, treads } = plan.spiral
    for (const { angle, top } of treads) {
      // A wedge round the post, its middle at `angle` from +f towards +s (SpiralParts).
      const arc = (r: number, steps: number[]) => steps.map((k): StairLocal => ({ f: r * Math.cos(angle + k), s: r * Math.sin(angle + k) }))
      const h = STAIR_SPIRAL_STEP / 2
      const wedge = world([...arc(radius, [-h, -h / 2, 0, h / 2, h]), ...arc(post, [h, -h])])
      surfaces.push(solid(wedge, base + top - TREAD_THICKNESS, base + top))
    }
    blockers.push(solid(ring(stair.at, STAIR_POST_RADIUS), base, base + rise))
  }
  if (isBent(stair)) for (const part of [...surfaces, ...blockers]) part.overItself = true
  return { surfaces, blockers }
}

// Roofs.

/** how far past its furthest eave point a pitched roof is read, metres: a margin for the squares */
const ROOF_MARGIN = 0.1
/** how far past its nodes a pitched roof was read before R2, metres: the box never gets smaller than this */
const ROOF_REACH_BEFORE = 1.5

/**
 * How far past each corner a pitched roof's eave may reach out along its mitre, per metre of eave out of the edges'
 * lines: sqrt 2 at a square corner, whichever way the roof is turned, and more at a sharper one (held to 10, a spike).
 */
function mitreOf(nodes: readonly Vec2[]): number {
  const count = nodes.length
  const normal = (i: number) => {
    const [a, b] = [nodes[i], nodes[(i + 1) % count]]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return length > 0 ? { x: (b.z - a.z) / length, z: -(b.x - a.x) / length } : null
  }
  let worst = Math.SQRT2
  for (let k = 0; k < count; k++) {
    const [before, after] = [normal((k + count - 1) % count), normal(k)]
    if (!before || !after) continue
    const halfTurn = Math.sqrt(Math.max(0, (1 + before.x * after.x + before.z * after.z) / 2))
    worst = Math.max(worst, 1 / Math.max(halfTurn, 0.1))
  }
  return worst
}

/**
 * How far past its nodes (a cone: past its centre) a pitched roof is read, metres (R2): its largest overhang past the
 * largest outer face it is built on (eaveSupports), out along a corner's mitre, (overhang + outer) * sqrt 2 at a square
 * corner however it is turned, plus ROOF_MARGIN. A box square round the nodes would cut off a turned corner's tip.
 */
export function roofReach(view: HouseDoc, roof: HouseDoc['roofs'][string]): number {
  const out = Math.max(0, ...roof.overhangs) + Math.max(...eaveSupports(view, roof))
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  // Never less than the 1.5 read before R2: the squares start at the box's corner, so a smaller box would move every
  // square of a roof that was already read right.
  if (circle) return circle.radius + Math.max(ROOF_REACH_BEFORE, out * Math.SQRT2 + ROOF_MARGIN)
  return Math.max(ROOF_REACH_BEFORE, out * mitreOf(roof.nodes) + ROOF_MARGIN)
}
/** cells in a row this close in height are one body */
const ROOF_MERGE = 0.02

/**
 * The roofs as the walker meets them (SPEC v15, decided for the user): a flat roof's top is a surface, its outline as
 * drawn (overhang included) from its underside to its top; a pitched roof is never stood on, but stops the walker where
 * it is in the way. It is read in ROOF_CELL squares, each a body from the lowest underside to the highest top that
 * roofSurfaceAt gives at its corners, edge middles and centre (a square counts when its centre is under the roof).
 * Roofs are cut as RoofMeshes cuts them: by every cutter whose bounds reach them (useCutPieces, no slab rule).
 */
function roofParts(view: HouseDoc, cuts: readonly CutPrism[]): { surfaces: Solid[]; blockers: Solid[] } {
  const surfaces: Solid[] = []
  const blockers: Solid[] = []
  for (const roof of Object.values(view.roofs)) {
    if (isHidden(view, 'roof', roof) || levelIndex(view, roof.levelId) < 0) continue
    const style = drawnStyle(roof)
    const at = roofSurfaces(view, roof)
    if (style === 'flat') {
      const outline = flatRoofOutline(view, roof)
      const height = outline.length >= 3 ? at(outline.reduce((c, p) => ({ x: c.x + p.x / outline.length, z: c.z + p.z / outline.length }), { x: 0, z: 0 })) : null
      // A flat roof's surfaces are the same everywhere; read them off its first node when its centre is off it (an L).
      const flat = height ?? at(roof.nodes[0])
      if (outline.length >= 3 && flat) surfaces.push(...cutSolid(solid(outline, flat.under, flat.top), cuts.filter(({ glazed }) => glazed !== roof.id)))
      continue
    }
    // v17: where a dormer stands the roof is cut away; the dormer stops the walker as its own boxes (SPEC v17 rule 12).
    const dormers = fittedDormers(roof, levelTop(view, roof.levelId), pitchedEdgeFaces(view, roof))
    const holes = dormers.map(({ shape }) => shape.footprint)
    for (const cell of pitchedCells(roof, style, at, roofReach(view, roof), holes)) blockers.push(...cutSolid(cell, cuts))
    for (const { dormer, shape } of dormers) blockers.push(...dormerBodies(dormer, shape))
  }
  return { surfaces, blockers }
}

/**
 * v17: a dormer as the walker meets it: each cheek and the front a box from the main roof's underside to its top, and
 * its roof a box over its footprint from under its eave to its highest point.
 */
function dormerBodies(dormer: Dormer, shape: DormerShape): Solid[] {
  const parts = dormerParts(dormer, shape)
  const bottom = shape.foot - shape.face.drop
  const half = dormer.width / 2
  const at = (k: number, s: number) => dormerPoint(dormer, shape, k, s)
  const out: Solid[] = parts.walls.slice(0, 2).map(({ outline, through }) => {
    const [front, , back] = outline
    const plan = [front, back].map((p) => ({ x: p.x, z: p.z }))
    return solid([plan[0], plan[1], { x: plan[1].x + through.x, z: plan[1].z + through.z }, { x: plan[0].x + through.x, z: plan[0].z + through.z }], bottom, Math.max(...outline.map((p) => p.y)))
  })
  const roofTop = Math.max(...parts.roofs.flatMap((slab) => slab.top.map((p) => p.y)))
  const frontTop = shape.ridge ? shape.ridge.height : shape.eave
  out.push(solid([at(0, -half), at(0, half), at(DORMER_WALL, half), at(DORMER_WALL, -half)], bottom, frontTop))
  const roofDrop = Math.max(...parts.roofs.map((slab) => slab.drop))
  out.push(solid(shape.footprint, shape.eave - roofDrop, roofTop))
  return out
}

/** A pitched roof in squares, each a body; squares side by side in a row at one height are joined. */
function pitchedCells(roof: HouseDoc['roofs'][string], style: string, at: ReturnType<typeof roofSurfaces>, reach: number, holes: readonly Vec2[][] = []): Solid[] {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity]
  const circle = style === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  const points = circle ? [circle.center] : roof.nodes
  for (const p of points) [x0, x1, z0, z1] = [Math.min(x0, p.x - reach), Math.max(x1, p.x + reach), Math.min(z0, p.z - reach), Math.max(z1, p.z + reach)]
  const out: Solid[] = []
  const nx = Math.ceil((x1 - x0) / ROOF_CELL)
  const nz = Math.ceil((z1 - z0) / ROOF_CELL)
  for (let j = 0; j < nz; j++) {
    const za = z0 + j * ROOF_CELL
    let run: { from: number; to: number; bottom: number; top: number } | null = null
    const close = () => {
      if (run) out.push(solid([{ x: run.from, z: za }, { x: run.to, z: za }, { x: run.to, z: za + ROOF_CELL }, { x: run.from, z: za + ROOF_CELL }], run.bottom, run.top))
      run = null
    }
    for (let i = 0; i < nx; i++) {
      const xa = x0 + i * ROOF_CELL
      const middle = { x: xa + ROOF_CELL / 2, z: za + ROOF_CELL / 2 }
      // v17: a square whose middle is where a dormer cut the roof away is no roof (SPEC v17 rule 12).
      const centre = holes.some((hole) => pointInPolygon(middle, hole)) ? null : at(middle)
      if (!centre) {
        close()
        continue
      }
      let [bottom, top] = [centre.under, centre.top]
      for (const u of [0, 0.5, 1]) {
        for (const v of [0, 0.5, 1]) {
          const s = at({ x: xa + u * ROOF_CELL, z: za + v * ROOF_CELL })
          if (s) [bottom, top] = [Math.min(bottom, s.under), Math.max(top, s.top)]
        }
      }
      const current = run as { from: number; to: number; bottom: number; top: number } | null
      if (current && Math.abs(current.bottom - bottom) <= ROOF_MERGE && Math.abs(current.top - top) <= ROOF_MERGE) {
        run = { ...current, to: xa + ROOF_CELL, bottom: Math.min(current.bottom, bottom), top: Math.max(current.top, top) }
      } else {
        close()
        run = { from: xa, to: xa + ROOF_CELL, bottom, top }
      }
    }
    close()
  }
  return out
}

// Bodies.

interface Doorway {
  opening: Opening
  /** world metres: the floor the doorway opens onto, and its sill */
  floor: number
  sill: number
}

/**
 * Whether the walker fits through this opening (SPEC v14 rule 10, as changed 2026-12-12): its sill at most STEP_UP over
 * the floor beside it (either side of the wall), its top at least WALKER_HEIGHT over that floor, whatever fills it: glass
 * at floor height is a sliding door, unless it is fixed (v25 V5, V6). Windows, with their sill higher than a step on both
 * sides, still stop it. That it is wider than the body is left to the walls beside the hole, which stop a body that does
 * not fit.
 */
function doorwayOf(view: HouseDoc, wall: Wall, opening: Opening, surfaces: readonly Solid[]): Doorway | null {
  // v16 (SPEC rule 8): a round opening is never a doorway, and an arch is one only if its jambs reach the walker's height.
  if (openingShape(opening) === 'round') return null
  // v25 (SPEC V6): fixed glass is a wall, whatever its height; doors and bare holes ignore glazing.
  if (glassFixed(opening)) return null
  // v24 (SPEC H7): a door in a wall hanging over its own floor opens onto nothing; the walker passes under the wall.
  if (hangsOver(view, wall, wall.levelId)) return null
  const bottom = levelBase(view, wall.levelId) + bottomOf(wall)
  const sill = bottom + opening.sill
  const head = sill + springing(opening)
  const centre = pointAt(wall, opening.offset)
  const normal = leftNormalAt(wall, opening.offset)
  const sides = wallSides(wall)
  let floor = -Infinity
  for (const reach of [sides.left + FLOOR_PROBE, -(sides.right + FLOOR_PROBE)]) {
    const beside = { x: centre.x + normal.x * reach, z: centre.z + normal.z * reach }
    const top = topUnder(surfaces, beside, sill + STEP_UP)
    if (sill - top <= STEP_UP + 1e-9 && head - top >= WALKER_HEIGHT - 1e-9) floor = Math.max(floor, top)
  }
  if (floor === -Infinity) return null
  return { opening, floor, sill }
}

/** The strip of wall under a raised doorway: a step to stand on rather than a body. */
function threshold(wall: Wall, bottom: number, { opening, sill }: Doorway): Solid {
  const sides = wallSides(wall)
  const edge = (along: number): [Vec2, Vec2] => {
    const c = pointAt(wall, along)
    const n = leftNormalAt(wall, along)
    return [
      { x: c.x + n.x * sides.left, z: c.z + n.z * sides.left },
      { x: c.x - n.x * sides.right, z: c.z - n.z * sides.right },
    ]
  }
  const [l0, r0] = edge(opening.offset - opening.width / 2)
  const [l1, r1] = edge(opening.offset + opening.width / 2)
  return solid([l0, l1, r1, r0], bottom, sill)
}

/**
 * Every wall's body as drawn (thickness, offset, curves, joins), parted where a doorway (a door, or glass at floor
 * height) lets the walker through, and less what cut shapes take out of each of its prisms (useCutPrisms: each prism
 * meets every cut whose bounds reach it). What a cut leaves under it, at most STEP_UP over the wall's foot, is a step.
 */
function wallParts(view: HouseDoc, surfaces: readonly Solid[], cuts: readonly CutPrism[]): { blockers: Solid[]; steps: Solid[] } {
  const bands = wallBands(view, view.levels.at(-1)!.id)
  // v44 (SPEC v44 rule 7): an opening's part on its own storey, on every wall it crosses; never the part on a wall above.
  const byWall = ownStoreyHolesOn(view)
  const blockers: Solid[] = []
  const steps: Solid[] = []
  const doorwaysOf = new Map(Object.values(view.walls).map((wall) => [wall.id, (byWall.get(wall.id) ?? []).flatMap((opening) => doorwayOf(view, wall, opening, surfaces) ?? [])]))
  // v16: a corner window whose two halves are both doorways leaves its corner open, as drawn (SPEC v16 rule 10).
  const throughCorners = cornerPairs(view).filter(({ members }) =>
    members.every(({ wall, opening }) => doorwaysOf.get(wall.id)?.some((d) => d.opening.id === opening.id)),
  )
  const openEnds = new Map<string, OpenEnd[]>()
  for (const { members } of throughCorners) {
    for (const { wall, end, opening } of members) openEnds.set(wall.id, [...(openEnds.get(wall.id) ?? []), { end, bottom: 0, top: opening.sill + opening.height }])
  }
  for (const wall of Object.values(view.walls)) {
    if (isHidden(view, 'wall', wall)) continue
    const bottom = levelBase(view, wall.levelId) + bottomOf(wall)
    const doorways = doorwaysOf.get(wall.id) ?? []
    // The hole runs down to the wall's bottom; what is under a raised sill is a step instead.
    const holes = doorways.map(({ opening }) => ({ ...opening, sill: 0, height: opening.sill + opening.height }))
    // The strip under a raised sill is wall on screen, cut as the wall is; what a cut leaves of it is still a step.
    for (const doorway of doorways) if (doorway.opening.sill > 1e-6) steps.push(...cutSolid(threshold(wall, bottom, doorway), cuts))
    for (const band of bands.get(wall.id) ?? []) {
      const raised = band === bands.get(wall.id)?.at(-1) ? raisedTop(view, wall) : null
      for (const prism of wallPrisms(wall, holes, band.top, band.ends, band.bottom, raised, openEnds.get(wall.id))) {
        for (const part of cutSolid(solid(prism.corners, bottom + prism.bottom, bottom + prism.top), cuts)) {
          if (part.under && part.top - bottom <= STEP_UP + 1e-9) steps.push(part)
          else blockers.push(part)
        }
      }
    }
  }
  return { blockers, steps }
}

const moved = (p: Vec2, step: Step3 | null): Vec2 => (step ? { x: p.x + step.x, z: p.z + step.z } : p)

function columnBody(view: HouseDoc, column: Column, step: Step3 | null): Solid {
  const at = moved(column.at, step)
  const bottom = levelBase(view, column.levelId) + bottomOf(column) + (step?.y ?? 0)
  const half = column.width / 2
  const outline =
    column.section === 'round'
      ? ring(at, half)
      : [
          { x: at.x - half, z: at.z - half },
          { x: at.x + half, z: at.z - half },
          { x: at.x + half, z: at.z + half },
          { x: at.x - half, z: at.z + half },
        ]
  return solid(outline, bottom, bottom + column.height)
}

/** A solid shape's footprint: the box round it on plan, from its bottom to its top. */
function shapeBody(corners: { x: number; y: number; z: number }[], step: Step3 | null): Solid {
  const xs = corners.map((c) => c.x + (step?.x ?? 0))
  const zs = corners.map((c) => c.z + (step?.z ?? 0))
  const ys = corners.map((c) => c.y + (step?.y ?? 0))
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return solid(
    [
      { x: x0, z: z0 },
      { x: x1, z: z0 },
      { x: x1, z: z1 },
      { x: x0, z: z1 },
    ],
    Math.min(...ys),
    Math.max(...ys),
  )
}

/** A solid shape as the walker meets it: one box or outline, v50: or one on a curved wall in strips round its arc. */
function shapeSolids(view: HouseDoc, shape: FreeShape, step: Step3 | null): Solid[] {
  if (shape.bend === undefined || !isUpright(shape)) return [shapeSolid(view, shape, step)]
  const { x, y, z } = step ?? { x: 0, y: 0, z: 0 }
  return wallStrips(view, shape, 0, shape.size.z).map(({ outline, bottom, top }) => solid(outline.map((p) => ({ x: p.x + x, z: p.z + z })), bottom + y, top + y))
}

/** The box round it; v50: one pushed up out of a floor or a roof by its own outline. */
function shapeSolid(view: HouseDoc, shape: FreeShape, step: Step3 | null): Solid {
  if (!isFlat(shape) && !(isSloped(shape) && slopeSolid(shape)?.upright)) return shapeBody(shapeCorners(view, shape), step)
  const base = levelBase(view, shape.levelId) + (step?.y ?? 0)
  const outline = laidOutline(shape)
  const heights = outline.map(({ y }) => base + y)
  // On a slope it is as tall as its height over its highest corner, from its lowest.
  return solid(outline.map((p) => ({ x: p.x + (step?.x ?? 0), z: p.z + (step?.z ?? 0) })), Math.min(...heights), Math.max(...heights) + shape.size.z)
}

/**
 * Columns and solid shapes, stored ones and a repeat's copies (drawn instanced, so not in the view). Only a stored solid
 * shape is cut (ShapeMeshes); columns and a repeat's copies are drawn uncut.
 */
function bodies(view: HouseDoc, cuts: readonly CutPrism[]): Solid[] {
  const out: Solid[] = []
  for (const column of Object.values(view.columns)) if (!isHidden(view, 'column', column)) out.push(columnBody(view, column, null))
  for (const shape of Object.values(view.shapes)) {
    if (shape.mode === 'cut' || isHidden(view, 'shape', shape)) continue
    for (const one of shapeSolids(view, shape, null)) out.push(...cutSolid(one, cuts))
  }
  for (const repeat of Object.values(view.repeats)) {
    const copies = instancedCopies(view, repeat)
    copies.columns.forEach((column, i) => {
      if (isHidden(view, 'column', column)) return
      for (const step of copies.columnCopies[i].steps) out.push(columnBody(view, column, step))
    })
    for (const shape of copies.shapes) {
      if (isHidden(view, 'shape', shape)) continue
      for (const step of copies.steps) out.push(...shapeSolids(view, shape, step))
    }
  }
  return out
}

/**
 * v16 rule 15: each run of a facade layer stops the walker as one box, gap + depth deep from its face, from the wall's
 * bottom to its top (not cut by cut shapes: a known limit). Hidden walls have none.
 */
function facadeBlockers(view: HouseDoc): Solid[] {
  const blockers: Solid[] = []
  for (const wall of Object.values(view.walls)) {
    if (isHidden(view, 'wall', wall)) continue
    const base = levelBase(view, wall.levelId)
    for (const side of ['left', 'right'] as const) {
      for (const box of layerWalkerBoxes(view, wall, side)) blockers.push(solid(box.corners, base + box.y0, base + box.y1))
    }
  }
  return blockers
}

/**
 * v25 (SPEC V1, V2): a railing round a hole stops the walker as drawn: each run a body RAIL_WIDTH wide, centred on the
 * run, from the floor it stands on to RAILING_HEIGHT above it. A void's runs stand from its own level; a stair's from
 * the level above. The conditions are the ones the screen mounts them under (VoidMeshes, StairMeshes' StairRailingMount).
 */
function holeRailings(doc: HouseDoc, view: HouseDoc): Solid[] {
  const body = (run: Run, foot: number): Solid => {
    const [a, b] = run
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const h = RAIL_WIDTH / 2
    const [nx, nz] = [(-(b.z - a.z) / length) * h, ((b.x - a.x) / length) * h]
    const quad = [
      { x: a.x + nx, z: a.z + nz },
      { x: b.x + nx, z: b.z + nz },
      { x: b.x - nx, z: b.z - nz },
      { x: a.x - nx, z: a.z - nz },
    ]
    return solid(quad, foot, foot + RAILING_HEIGHT)
  }
  const out: Solid[] = []
  // Voids: the view's, so repeat copies count, as StoredVoids draws them; their runs read the stored house.
  for (const shape of Object.values(view.voids)) {
    if (isHidden(view, 'void', shape) || levelIndex(view, shape.levelId) < 0) continue
    const foot = levelBase(view, shape.levelId)
    // v39 (SPEC v39 rule 9): a curved run by each straight piece it is drawn in.
    for (const run of voidRuns(doc, shape)) for (const piece of runPieces(run)) out.push(body(piece, foot))
  }
  // Stair holes: the stored stairs only. A repeat copy cuts no hole, so it has no railing (StairRailingMount).
  for (const stair of Object.values(doc.stairs)) {
    if (!stair.railing || isHidden(view, 'stair', stair) || levelIndex(doc, stair.levelId) < 0) continue
    const above = doc.levels[levelIndex(doc, stair.levelId) + 1]
    if (!above) continue
    const foot = levelBase(view, above.id)
    for (const run of stairRuns(doc, stair)) out.push(body(run, foot))
  }
  return out
}

/** The house as the walker meets it: what stops the body, and what the feet stand on. */
export function meetings(doc: HouseDoc): { blockers: Solid[]; surfaces: Solid[] } {
  const view = houseView(doc)
  // The cutters are the stored house's (the cut store's), hidden cut shapes too: a hidden cut still cuts.
  const all = cutPrisms(doc)
  const cuts = all.filter(({ slope }) => !slope)
  const surfaces = floorSurfaces(view, cuts)
  const blockers: Solid[] = []
  for (const stair of Object.values(view.stairs)) {
    if (isHidden(view, 'stair', stair) || levelIndex(view, stair.levelId) < 0) continue
    const parts = stairParts(view, stair)
    surfaces.push(...parts.surfaces)
    blockers.push(...parts.blockers)
  }
  for (const railing of Object.values(view.railings)) {
    if (isHidden(view, 'railing', railing) || levelIndex(view, railing.levelId) < 0) continue
    // v15: a railing's every segment stops the walker from its foot to its top (rule 11).
    const foot = levelBase(view, railing.levelId) + (railing.base ?? 0)
    // v42 (R5): a solid railing's body as drawn, fitted to the house.
    for (const outline of railingWalls(railing.nodes, railing.kind, railing, view)) blockers.push(solid(outline, foot, foot + railing.height))
  }
  blockers.push(...holeRailings(doc, view))
  for (const piece of Object.values(view.furniture)) {
    if (isHidden(view, 'furniture', piece) || levelIndex(view, piece.levelId) < 0) continue
    // v18: each piece stops the walker as its body, turned, unless it is no higher than a step; it is never stood on (rule 11).
    if (piece.height <= STEP_UP + 1e-9) continue
    // v21: a fixture on a ceiling or a wall never stops the walker (SPEC v21 L3).
    if (isMounted(piece.kind)) continue
    const foot = furnitureFoot(view, piece)
    // v52: a tree stops the walker by its stems as drawn, not its crown; every other piece by its body (SPEC v52 rule 12).
    const outlines = treeStems(piece)?.map((stem) => stemCorners(piece, stem)) ?? [furnitureCorners(piece)]
    for (const outline of outlines) blockers.push(solid(outline, foot, foot + piece.height))
  }
  const roofs = roofParts(view, all)
  surfaces.push(...roofs.surfaces)
  blockers.push(...roofs.blockers)
  const walls = wallParts(view, surfaces, cuts)
  surfaces.push(...walls.steps)
  blockers.push(...walls.blockers, ...facadeBlockers(view), ...bodies(view, cuts))
  return { blockers, surfaces }
}
