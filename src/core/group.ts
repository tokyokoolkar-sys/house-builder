// Groups (SPEC v8): taking a set of objects out of the house, turning, mirroring or moving them,
// and putting them back as if drawn there. Move, rotate, mirror, paste and duplicate all go through
// insertClip, so they share every rule: walls join what they land on, the joints they leave are
// healed, and a change is all or nothing. Free shapes go along since v10 (Q21).
import { isHidden, isLocked, type Flagged } from './lockFlags'
import { floorOutline } from '../features/floors/floorOutline'
import { gableFrame } from '../features/roofs/geometry'
import { followWalls, isAttached, mirroredOnWall, type Attached } from '../features/shapes/attach'
import { keyOf } from '../features/shapes/join/joins'
import { shapePlace } from '../features/shapes/geometry'
import { heldLift } from '../features/shapes/shapeRules'
import { HOUSE_CAP_TEXT, HOUSE_COPY_MAX, houseCopies } from '../features/repeat/caps'
import { stairProblem } from '../features/stairs/stairRules'
import { heldToEnds } from '../features/openings/cornerEnd'
import { panesShown } from '../features/openings/panesShown'
import { arcLength } from '../features/walls/arc'
import { edited } from '../features/walls/graph'
import { healJoints, placeWall } from '../features/walls/place'
import { rememberCustom } from './finishes'
import { bottomOf, levelIndex, wallBaseMax, wallTop } from './levels'
import type {
  ColorRef,
  Column,
  Furniture,
  Railing,
  FloorShape,
  Follower,
  FreeShape,
  HouseDoc,
  Id,
  Level,
  Opening,
  Repeat,
  RepeatMember,
  RoofShape,
  RoomFinish,
  Selection,
  ShapeHost,
  Stair,
  Step3,
  Vec2,
  Void,
  Wall,
} from './types'
import { recordsOf } from './collections'
import { placedShape, placePoint, type Placement } from './placement'
export { IDENTITY, placedShape, placePoint, type Placement } from './placement'
import { onLot } from './lot'
import { isPlantKind, normalDeg } from '../features/furniture/furnitureKinds'
import { pastedSeed, plantsLike } from '../features/furniture/plantShapes'
import { unwrappedLayer } from '../features/facade/wrap/settle'
import { clipFollowers, followsAlong, placeFollowers } from '../features/follow/group'

/** What a group holds: whole objects, as stored. The clipboard's text is this, with a header. */
export interface Clip {
  /** the levels its objects stand on, lowest first */
  levels: Level[]
  walls: Wall[]
  /** the openings of its walls (never an opening whose wall is not in the clip) */
  openings: Opening[]
  /**
   * The shapes attached to its walls (SPEC v10 Q14), which go where their wall goes, as its openings do; never one
   * whose wall is not in the clip. A clip read back from the clipboard carries none yet.
   */
  attached?: Attached[]
  /** those of `attached` that were selected themselves: their copies are selected too */
  attachedSelected?: Id[]
  floors: FloorShape[]
  roofs: RoofShape[]
  columns: Column[]
  /** v15: placed railings (SPEC v15 rule 12); a clip from before v15 has none */
  railings?: Railing[]
  stairs: Stair[]
  voids: Void[]
  rooms: RoomFinish[]
  /** free shapes (SPEC v10 Q21); a clip made by hand for walls alone (a junction's preview) may leave it out */
  shapes?: FreeShape[]
  /** v50: those of `shapes` that came with their floor or roof (SPEC v50 rule 7), not selected themselves */
  hosted?: Id[]
  /** each tall wall's top in metres from its floor, for a house that lacks the level it reached */
  wallTops: Record<Id, number>
  /** the custom colours its finishes use */
  customColors: string[]
  /** v12: the selected repeats (SPEC v12 rule 4); their members are always in the clip */
  repeats?: Repeat[]
  /** v18: furniture (SPEC v18 rule 3); a clip from before v18 has none */
  furniture?: Furniture[]
  /** v52: how many plants of the house looked like this one when it was taken (plantsLike), where that is more than one */
  plantsLike?: Record<Id, number>
  /** v48 (SPEC v48 rule 9): the followers whose source and every part are in the clip; a clip from before v48 has none */
  followers?: Follower[]
}

/** The clip's free shapes; none in a clip that leaves them out. */
export const clipShapes = (clip: Clip): FreeShape[] => clip.shapes ?? []

/**
 * v16 (SPEC v16 rule 4): the join a copy of a shape takes. The copies of one join share one new id, made when this is
 * called; a shape whose join partners are not among `shapes` (the ones being copied) loses its join.
 */
export function copiedJoins(shapes: readonly FreeShape[]): (shape: FreeShape) => Id | undefined {
  // A join is its level and id together (joins.ts): the same id on two levels is two joins, copied apart.
  const counts = new Map<string, number>()
  for (const shape of shapes) {
    const key = keyOf(shape)
    if (key !== undefined) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const fresh = new Map<string, Id>()
  return (shape) => {
    const key = keyOf(shape)
    if (key === undefined || (counts.get(key) ?? 0) < 2) return undefined
    if (!fresh.has(key)) fresh.set(key, crypto.randomUUID())
    return fresh.get(key)
  }
}

/** A copy with its join set, or with none when `join` is undefined. */
export function withJoin<T extends FreeShape>(copy: T, join: Id | undefined): T {
  if (join === undefined) delete copy.join
  else copy.join = join
  return copy
}

/** The objects in a group, by kind (walls also take their openings). */
export interface Extracted {
  clip: Clip
  /** openings that were selected without their wall, so left out (SPEC v8 Q24) */
  leftOut: number
}

const has = <T>(record: Record<Id, T>, id: Id) => Object.hasOwn(record, id)

export interface ExtractOptions {
  /** copy and duplicate: a locked or hidden opening or attached shape stays behind (SPEC v14 rule 14); a move keeps it */
  copy?: boolean
  /** v50: a move: the shapes on the followers of what is picked go along, as the followers do on their own */
  move?: boolean
}

/**
 * v38 (SPEC v38 rules 17 and 21): a wall as a copy carries it (copy, duplicate, the clipboard, saved parts): each face
 * in a wrap keeps the pattern unwrapped, measured from its own start.
 */
function copiedWall(doc: HouseDoc, id: Id): Wall {
  const wall = structuredClone(doc.walls[id])
  for (const side of ['left', 'right'] as const) {
    if (wall.facade?.[side]?.wrap) wall.facade = { ...wall.facade, [side]: structuredClone(unwrappedLayer(doc, id, side)) }
  }
  return wall
}

/** Copies the selected objects out of the doc. */
export function extractGroup(doc: HouseDoc, picked: readonly Selection[], options: ExtractOptions = {}): Extracted {
  const kept = (kind: 'opening' | 'shape', thing: Flagged) => !options.copy || !(isLocked(doc, kind, thing) || isHidden(doc, kind, thing))
  // A selected repeat brings its members, and comes along itself (SPEC v12 rule 4).
  const repeats = picked.flatMap((one) => (one.kind === 'repeat' && has(doc.repeats, one.id) ? [doc.repeats[one.id]] : []))
  const selected = repeats.length
    ? [...picked.filter((one) => one.kind !== 'repeat'), ...repeats.flatMap((r) => r.members.map(({ kind, id }): Selection => ({ kind, id })))]
    : picked
  const ids = (kind: Selection['kind']) => new Set(selected.filter((s) => s.kind === kind).map((s) => s.id))
  const wallIds = ids('wall')
  const walls = [...wallIds].filter((id) => has(doc.walls, id)).map((id) => (options.copy ? copiedWall(doc, id) : structuredClone(doc.walls[id])))
  const openings = Object.values(doc.openings).filter((o) => wallIds.has(o.wallId) && kept('opening', o)).map((o) => structuredClone(o))
  // An attached shape travels with its wall, selected or not; selected without it, it stays on its wall.
  const attached = Object.values(doc.shapes)
    .filter((s): s is Attached => isAttached(s) && wallIds.has(s.attach.wallId) && kept('shape', s))
    .map((s) => structuredClone(s))
  const selectedShapes = ids('shape')
  // v50: so does a shape on a floor or roof with that; it is copied as the free shapes are, for it stores where it stands.
  const [floorIds, roofIds] = [ids('floor'), ids('roof')]
  const follows = options.move ? followsAlong(doc, selected) : () => false
  const goes = ({ kind, id }: ShapeHost) => (kind === 'floor' ? floorIds : roofIds).has(id) || follows(kind === 'floor' ? doc.floors[id] : doc.roofs[id])
  const hosted = Object.values(doc.shapes).filter((s) => s.host && goes(s.host) && kept('shape', s))
  const hostedIds = new Set(hosted.map((s) => s.id))
  const leftOut = [...ids('opening')].filter((id) => has(doc.openings, id) && !wallIds.has(doc.openings[id].wallId)).length
  const pick = <T>(record: Record<Id, T>, kind: Selection['kind']) =>
    [...ids(kind)].filter((id) => has(record, id)).map((id) => structuredClone(record[id]))
  const clip: Clip = {
    levels: [],
    walls,
    openings,
    ...(attached.length ? { attached } : {}),
    ...(attached.some((s) => selectedShapes.has(s.id)) ? { attachedSelected: attached.filter((s) => selectedShapes.has(s.id)).map((s) => s.id) } : {}),
    floors: pick(doc.floors, 'floor'),
    roofs: pick(doc.roofs, 'roof'),
    columns: pick(doc.columns, 'column'),
    railings: pick(doc.railings, 'railing'),
    furniture: pick(doc.furniture, 'furniture'),
    stairs: pick(doc.stairs, 'stair'),
    voids: pick(doc.voids, 'void'),
    rooms: pick(doc.rooms, 'room'),
    // An attached shape's stored place may lag its wall. It is copied where it stands, so that a copy
    // taken without the wall (which loses the attachment) lands where the shape was.
    // A shape on a selected wall travels in `attached` with it; listed here too it would be placed twice.
    shapes: [
      ...pick(doc.shapes, 'shape').filter((shape) => !hostedIds.has(shape.id) && (!shape.attach || !wallIds.has(shape.attach.wallId))).map((shape) => {
        if (!shape.attach) return shape
        const { at, yaw } = shapePlace(doc, shape)
        return { ...shape, at, rotation: { ...shape.rotation, yaw } }
      }),
      ...hosted.map((shape) => structuredClone(shape)),
    ],
    wallTops: Object.fromEntries(walls.filter((w) => w.heightTo !== undefined || w.height !== undefined).map((w) => [w.id, wallTop(doc, w)])),
    customColors: [],
    ...(repeats.length ? { repeats: repeats.map((r) => structuredClone(r)) } : {}),
  }
  const riding = hosted.filter((s) => !selectedShapes.has(s.id)).map((s) => s.id)
  if (riding.length) clip.hosted = riding
  const like = (clip.furniture ?? []).filter((f) => isPlantKind(f.kind)).map((f) => [f.id, plantsLike(doc, f)] as const).filter(([, n]) => n > 1)
  if (like.length) clip.plantsLike = Object.fromEntries(like)
  const followers = clipFollowers(doc, clip)
  if (followers.length) clip.followers = followers
  const used = new Set(clipObjects(clip).map((o) => o.levelId))
  clip.levels = doc.levels.filter((level) => used.has(level.id)).map((level) => ({ ...level }))
  const text = JSON.stringify(clip)
  clip.customColors = doc.customColors.filter((color) => text.includes(`"${color}"`))
  return { clip, leftOut }
}

const clipObjects = (clip: Clip): { id: Id; levelId: Id }[] => [
  ...clip.walls,
  ...clip.floors,
  ...clip.roofs,
  ...clip.columns,
  ...(clip.railings ?? []),
  ...clip.stairs,
  ...clip.voids,
  ...clip.rooms,
  ...clipShapes(clip),
  ...(clip.furniture ?? []),
]

export const isEmptyClip = (clip: Clip) => clipObjects(clip).length === 0

/** The number of quarter turns in `angle`, or null when it is not a whole number of them. */
export function quarterTurns(angle: number): number | null {
  const k = Math.round(angle / (Math.PI / 2))
  return Math.abs(angle - (k * Math.PI) / 2) < 1e-9 ? k : null
}

const mod = (n: number, m: number) => ((n % m) + m) % m

/** A floor placed: its points moved, turned or mirrored, its bends and Smooth points kept with them. */
export const placeFloor = <T extends { nodes: Vec2[]; bulges?: number[] }>(floor: T, placement: Placement): T =>
  placeOutline(floor, placement, floor.bulges ? ['bulges' as keyof T] : [])

/**
 * A node outline after a mirror keeps its winding (railing sides, platform faces, roof edges
 * depend on it): the nodes are read in reverse, starting so that edge 0 is still edge 0.
 */
function placeOutline<T extends { nodes: Vec2[] }>(shape: T, placement: Placement, perEdge: (keyof T)[]): T {
  const nodes = shape.nodes.map((p) => placePoint(p, placement))
  if (!placement.mirror) return { ...shape, nodes }
  const k = nodes.length
  const placed = { ...shape, nodes: nodes.map((_, j) => nodes[mod(1 - j, k)]) }
  for (const key of perEdge) {
    const values = shape[key] as unknown as number[]
    ;(placed[key] as unknown as number[]) = values.map((_, j) => values[mod(-j, k)])
  }
  // v46 (SPEC v46 rule 3): Smooth is kept per point, so it is renumbered as the points are, not as the edges.
  const smooth = (shape as { smooth?: boolean[] }).smooth
  if (smooth) (placed as { smooth?: boolean[] }).smooth = smooth.map((_, j) => smooth[mod(1 - j, k)])
  return placed
}

function placeRoof(roof: RoofShape, placement: Placement): RoofShape {
  const placed = placeOutline(roof, placement, ['bulges', 'overhangs'])
  // v17: a dormer stands where the roof's plan puts it, so it moves, turns and mirrors with the roof.
  if (roof.dormers) placed.dormers = roof.dormers.map((d) => ({ ...d, at: placePoint(d.at, placement) }))
  if (!placement.mirror) return placed
  // v15: a shed's high side follows its edge, which the mirror renumbers as it does the overhangs.
  if (roof.highEdge !== undefined) placed.highEdge = mod(-roof.highEdge, roof.nodes.length)
  // A butterfly's slopes are a gable's turned over: each keeps its pitch on its mirrored side the same way.
  if (roof.style !== 'gable' && roof.style !== 'butterfly') return placed
  // Each slope keeps its pitch on its mirrored side: compare where slope A faces before and after.
  const before = gableFrame(roof.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, 0)
  const after = gableFrame(placed.nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge, 0)
  const sideA = placePoint({ x: before.centre.x - before.across.x, z: before.centre.z - before.across.z }, { ...placement, offset: undefined })
  const centre = placePoint(before.centre, { ...placement, offset: undefined })
  const faced = (sideA.x - centre.x) * -after.across.x + (sideA.z - centre.z) * -after.across.z
  return faced > 0 ? placed : { ...placed, pitchDeg: roof.pitchDegB, pitchDegB: roof.pitchDeg }
}

/**
 * v42 (SPEC v42 R6): a placed railing's link to an edge goes with its part when the part is placed with it (its new id,
 * its edge renumbered by a mirror as the part's overhangs are); placed without its part, a copy lets go of the edge.
 * The commit then keeps the link only where the railing lies on that edge (followEdges).
 */
function withLink(railing: Railing, clip: Clip, placement: Placement, newId: (kind: RepeatMember['kind'], id: Id) => Id): Railing {
  const along = railing.along
  if (!along) return railing
  const part = along.kind === 'floor' ? clip.floors.find((f) => f.id === along.id) : clip.roofs.find((r) => r.id === along.id)
  if (!part) {
    const { along: _, ...free } = railing
    void _
    return free
  }
  const edge = placement.mirror ? mod(-along.edge, part.nodes.length) : along.edge
  return { ...railing, along: { ...along, id: newId(along.kind, along.id), edge } }
}

/** v17: a paste or duplicate gives each of its roof's dormers a new id, as the roof gets one; a move keeps them. */
function withDormerIds(roof: RoofShape, fresh: boolean): RoofShape {
  if (!fresh || !roof.dormers) return roof
  return { ...roof, dormers: roof.dormers.map((d) => ({ ...d, id: crypto.randomUUID() })) }
}

export function placeStair(stair: Stair, placement: Placement): Stair {
  let dir: number = stair.dir
  if (placement.mirror === 'x' && dir % 2 === 0) dir = 2 - dir
  if (placement.mirror === 'z' && dir % 2 === 1) dir = 4 - dir
  dir = mod(dir + (quarterTurns(placement.angle ?? 0) ?? 0), 4)
  const placed: Stair = { ...stair, at: placePoint(stair.at, placement), dir: dir as Stair['dir'] }
  // v12: a mirrored L, U or spiral turns the other way.
  if (placement.mirror && stair.kind && stair.kind !== 'straight') placed.turn = (stair.turn ?? 'left') === 'left' ? 'right' : 'left'
  // v55 (SPEC v55 rule 10): and one with `bends` at every landing, a spiral's kept ones too.
  if (placement.mirror && stair.bends) placed.bends = stair.bends.map((bend) => ({ ...bend, turn: bend.turn === 'left' ? 'right' : 'left' }))
  return placed
}

/**
 * v57: a mirror changes hands, and which of a sliding door's panels moves goes with its flip: of one or two panels the other one does.
 * Three or more look the same from either hand, and a hinged door's flip says its face too, which it keeps, also of glass (SPEC v57 rule 51).
 */
const mirroredOpening = (o: Opening): Opening => (o.fill === 'glass' && o.glazing !== 'hinged' && panesShown(o).across < 3 ? { ...o, flip: !o.flip } : o)

/**
 * A wall, its openings and its attached shapes in their new place. A mirrored wall is stored the other way round
 * (SPEC v8 Q14).
 */
function placeWallShape(
  wall: Wall,
  openings: Opening[],
  shapes: Attached[],
  placement: Placement,
): { wall: Wall; openings: Opening[]; shapes: Attached[] } {
  const a = placePoint(wall.a, placement)
  const b = placePoint(wall.b, placement)
  const length = arcLength(wall)
  // v16: the placed points are rounded, so the length moves by a hair; an opening that ended at an end (a corner
  // window) still ends exactly there.
  const held = (placed: Wall, list: Opening[]) => heldToEnds(list, length, arcLength(placed))
  if (!placement.mirror) {
    const placed = { ...wall, a, b }
    return { wall: placed, openings: held(placed, openings), shapes }
  }
  // Mirroring flips the bulge's sense and the sides; drawing it b→a flips both back, so each face
  // keeps its finish. Openings measure from the other end; the leaves stay on their face. v38: a wrap now runs the
  // other way along it, from the same node (SPEC v38 rule 17).
  const placed = { ...wall, a: b, b: a }
  for (const side of ['left', 'right'] as const) {
    const layer = placed.facade?.[side]
    if (layer?.wrap) placed.facade = { ...placed.facade, [side]: { ...layer, wrap: { ...layer.wrap, back: !layer.wrap.back } } }
  }
  return {
    wall: placed,
    openings: held(placed, openings.map((o) => mirroredOpening({ ...o, offset: length - o.offset }))),
    shapes: shapes.map((s) => mirroredOnWall(s, length)),
  }
}

/**
 * v18: a piece in its new place. Its centre moves as a point does and a turn adds to its rotation (both turn +x toward
 * +z). A mirror flips `mirrored` and mirrors its turn: across x the rotation is negated, front to back it is half a turn
 * minus it (as a shape's yaw is).
 */
export function placedFurniture(piece: Furniture, { mirror, angle = 0, ...rest }: Placement): Furniture {
  const turned = mirror === 'x' ? -piece.rotationDeg : mirror === 'z' ? 180 - piece.rotationDeg : piece.rotationDeg
  const placed: Furniture = {
    ...piece,
    at: placePoint(piece.at, { mirror, angle, ...rest }),
    rotationDeg: normalDeg(Math.round((turned + (angle * 180) / Math.PI) * 1e6) / 1e6),
  }
  if (mirror) {
    if (piece.mirrored) delete placed.mirrored
    else placed.mirrored = true
  }
  return placed
}

/** A repeat's step after the group's turn or mirror; up stays up. */
export function placeStep(step: Step3, { mirror, angle }: Placement): Step3 {
  const { x, z } = placePoint({ x: step.x, z: step.z }, { centre: { x: 0, z: 0 }, mirror, angle })
  return { x, y: step.y, z }
}

/** the house with the group in it, and the group's parts there, each kind in the clip's order */
export interface Landed {
  doc: HouseDoc
  selected: Selection[]
}
export type InsertClipResult = Landed | { error: string }

export interface InsertOptions {
  /** move, rotate, mirror: the group's own objects (by id, in `doc`) are taken out first */
  replace?: boolean
  /** paste, duplicate: every object gets a new id */
  freshIds?: boolean
  /** clip level id → level id in `doc`; missing ones keep their id */
  levels?: Record<Id, Id>
}

const OFF_LOT = 'Everything must stay on the lot'
const NO_LEVEL = 'The storey this goes on is no longer there'
export const QUARTER_ONLY = 'Stairs and square columns turn in quarter turns'

/**
 * Puts the clip into the doc at its new place, in one go (SPEC v8 Q10, Q25). Gives the new doc and
 * the new group, or the first reason it cannot be done; `doc` itself is never changed.
 */
export function insertClip(doc: HouseDoc, clip: Clip, placement: Placement, options: InsertOptions = {}): InsertClipResult {
  // Stairs face four ways and square columns have no angle of their own (SPEC v8 Q13).
  if (quarterTurns(placement.angle ?? 0) === null && (clip.stairs.length > 0 || clip.columns.some((c) => c.section === 'square'))) {
    return { error: QUARTER_ONLY }
  }
  const level = (id: Id) => options.levels?.[id] ?? id
  // An undo while a copy is in the hand may take the level it was to go on.
  if (clip.levels.some(({ id }) => levelIndex(doc, level(id)) < 0)) return { error: NO_LEVEL }
  const next: HouseDoc = structuredClone(doc)
  // Each object's new id, by kind, so that a repeat can name its members' new ids.
  const fresh = new Map<string, Id>()
  const newId = (kind: RepeatMember['kind'], id: Id): Id => {
    if (!options.freshIds) return id
    const key = `${kind}:${id}`
    if (!fresh.has(key)) fresh.set(key, crypto.randomUUID())
    return fresh.get(key)!
  }

  if (options.replace) {
    const ends: Vec2[] = []
    for (const wall of clip.walls) {
      const old = next.walls[wall.id]
      if (!old) continue
      ends.push(old.a, old.b)
      delete next.walls[wall.id]
      for (const o of Object.values(next.openings)) if (o.wallId === wall.id) delete next.openings[o.id]
      for (const s of Object.values(next.shapes)) if (s.attach?.wallId === wall.id) delete next.shapes[s.id]
    }
    for (const kind of ['floors', 'roofs', 'columns', 'stairs', 'voids', 'rooms'] as const) {
      for (const one of clip[kind]) delete next[kind][one.id]
    }
    // v15: railings are replaced as columns are (rule 12).
    for (const one of clip.railings ?? []) delete next.railings[one.id]
    // v18: and so is furniture.
    for (const one of clip.furniture ?? []) delete next.furniture[one.id]
    // A shape moved without its wall stays on it (below), so it stays in the house through the heal, which
    // re-homes it if its wall is joined into another.
    for (const shape of clipShapes(clip)) if (!(shape.attach && !options.freshIds)) delete next.shapes[shape.id]
    healJoints(next, ends)
  }

  const selected: Selection[] = []
  const wallIds = new Map(clip.walls.map((wall) => [wall.id, newId('wall', wall.id)]))
  /** each clip wall's pieces once placed: a wall can be split or joined as it lands */
  const wallPieces = new Map<Id, Id[]>()
  // Shapes go in before the walls, an attached one on its wall's new id, so that a wall placed after them finds them.
  const shapes: Selection[] = []
  // v16: a paste or duplicate gives its joins new ids (rule 4); a move keeps them.
  const joinOf = options.freshIds ? copiedJoins([...clipShapes(clip), ...(clip.attached ?? [])]) : (shape: FreeShape) => shape.join
  // v50: a shape whose floor or roof comes along belongs to that one where it lands.
  const hosts = new Set([...clip.floors.map((f) => `floor:${f.id}`), ...clip.roofs.map((r) => `roof:${r.id}`)])
  const riding = new Set(clip.hosted)
  for (const original of clipShapes(clip)) {
    if (original.attach && !options.freshIds) {
      // Moved without its wall, it stays on it as it was, or as the heal above re-homed it.
      if (!next.shapes[original.id]) next.shapes[original.id] = structuredClone(doc.shapes[original.id] ?? original)
      shapes.push({ kind: 'shape', id: original.id })
      continue
    }
    const shape = withJoin(placedShape({ ...structuredClone(original), id: newId('shape', original.id), levelId: level(original.levelId) }, placement), joinOf(original))
    // A free shape's centre stays on the lot (SPEC v10 Q23); an attached one stands where its wall has it.
    // Its wall is not in the clip (extractGroup sends those in `attached`): moved, it stays on its wall; a copy
    // comes off it, where the original stood (extractGroup wrote that place into it).
    if (shape.attach && options.freshIds) delete shape.attach
    // v50: one that comes with its floor or roof is on the lot when that is.
    const comes = shape.host !== undefined && (riding.has(original.id) || hosts.has(`${shape.host.kind}:${shape.host.id}`))
    if (!shape.attach && !comes && !onLot(doc, shape.at)) return { error: OFF_LOT }
    // How high one on a floor or roof stands is settled as the change is stored.
    if (shape.host) {
      const { kind, id } = shape.host
      if (hosts.has(`${kind}:${id}`)) shape.host = { kind, id: newId(kind, id) }
    } else {
      // Pasted onto a higher level it may stand over the top of the house: it is lowered to it (SPEC v10 Q23).
      shape.lift = heldLift(next, shape)
    }
    next.shapes[shape.id] = shape
    if (!riding.has(original.id)) shapes.push({ kind: 'shape', id: shape.id })
  }

  const carried: Id[] = []
  for (const original of clip.walls) {
    const id = wallIds.get(original.id)!
    const wall: Wall = { ...structuredClone(original), id, levelId: level(original.levelId) }
    if (wall.heightTo !== undefined && levelIndex(next, wall.heightTo) < 0) {
      // The level it reached is not in this house: it keeps its height in metres (SPEC v8 Q26).
      delete wall.heightTo
      wall.height = clip.wallTops[original.id]
    }
    // v24 (SPEC H11): a wall hung high on a taller level comes down to the bound of the level it lands on.
    if (bottomOf(wall) > wallBaseMax(next, wall)) wall.base = wallBaseMax(next, wall)
    const openings = clip.openings
      .filter((o) => o.wallId === original.id)
      .map((o) => ({ ...structuredClone(o), id: newId('opening', o.id), wallId: id }))
    const onWallOriginals = (clip.attached ?? []).filter((s) => s.attach.wallId === original.id)
    const onWallIds = onWallOriginals.map((s) => s.id)
    const onWall = onWallOriginals
      .map((s): Attached => withJoin({ ...structuredClone(s), id: newId('shape', s.id), levelId: level(s.levelId), attach: { ...s.attach, wallId: id } }, joinOf(s)))
    const placed = placeWallShape(wall, openings, onWall, placement)
    for (const o of placed.openings) next.openings[o.id] = o
    for (const s of placed.shapes) next.shapes[s.id] = s
    carried.push(...placed.shapes.map((s) => s.id))
    const picked = new Set(clip.attachedSelected ?? [])
    shapes.push(...onWall.filter((_, i) => picked.has(onWallIds[i])).map((s) => ({ kind: 'shape' as const, id: s.id })))
    const pieces = placeWall(next, placed.wall)
    if ('error' in pieces) return pieces
    wallPieces.set(original.id, pieces)
    selected.push(...pieces.map((piece) => ({ kind: 'wall' as const, id: piece })))
  }
  // They stand where their walls now are: moved, turned or mirrored with them.
  followWalls(next, carried)

  const add = <K extends 'floors' | 'roofs' | 'columns' | 'stairs' | 'voids' | 'rooms' | 'railings' | 'furniture'>(
    kind: K,
    place: (one: HouseDoc[K][Id], original: HouseDoc[K][Id]) => HouseDoc[K][Id],
  ): string | null => {
    // v18: furniture's field is its kind's name; every other field is its kind's plural.
    const single = (kind === 'furniture' ? 'furniture' : kind.slice(0, -1)) as Exclude<Selection['kind'], 'room' | 'repeat'>
    for (const original of (clip[kind] ?? []) as HouseDoc[K][Id][]) {
      const one = place({ ...structuredClone(original), id: newId(single as RepeatMember['kind'], original.id), levelId: level(original.levelId) }, original)
      // v19: a floor stays on the lot by its curve, not just its points; v39 a void too.
      const points = kind === 'floors' || kind === 'voids' ? floorOutline(one as FloorShape) : 'nodes' in one ? one.nodes : [(one as { at: Vec2 }).at]
      if (!points.every((p) => onLot(doc, p))) return OFF_LOT
      ;(next[kind] as Record<Id, typeof one>)[one.id] = one
      if (kind === 'rooms') {
        const room = one as RoomFinish
        selected.push({ kind: 'room', id: room.id, levelId: room.levelId, at: room.at })
      } else selected.push({ kind: single, id: one.id })
    }
    return null
  }
  const problem =
    // v19: a floor's bulges, when it has any, follow its edges as a roof's do.
    add('floors', (f) => placeFloor(f, placement)) ??
    // v39: a void's too.
    add('voids', (v) => placeOutline(v, placement, v.bulges ? ['bulges'] : [])) ??
    add('roofs', (r) => withDormerIds(placeRoof(r, placement), options.freshIds === true)) ??
    add('columns', (c) => ({ ...c, at: placePoint(c.at, placement) })) ??
    // v15: a railing is an open line, so a mirror keeps its order of points (not a closed outline's winding).
    add('railings', (r) => withLink({ ...r, nodes: r.nodes.map((p) => placePoint(p, placement)) }, clip, placement, newId)) ??
    add('stairs', (s) => placeStair(s, placement)) ??
    // v52: a pasted plant is one of its own, not the copied one again (SPEC v52 rule 7).
    add('furniture', (f, original) => {
      const placed = placedFurniture(f, placement)
      if (options.freshIds && isPlantKind(f.kind)) placed.seed = pastedSeed(doc, original, clip.plantsLike?.[original.id])
      if (placed.seed === undefined) delete placed.seed
      return placed
    }) ??
    add('rooms', (r) => ({ ...r, at: placePoint(r.at, placement) }))
  if (problem) return { error: problem }
  // v42 (SPEC v42 R6): a railing left behind keeps its link to a part moved in place; mirrored, that part's edges are
  // renumbered as its overhangs are, so the link goes with its edge.
  if (placement.mirror && !options.freshIds) {
    const mirrored = new Set([...clip.floors.map((f) => `floor:${f.id}`), ...clip.roofs.map((r) => `roof:${r.id}`)])
    for (const railing of Object.values(next.railings)) {
      const along = railing.along
      if (!along || !mirrored.has(`${along.kind}:${along.id}`) || (clip.railings ?? []).some((r) => r.id === railing.id)) continue
      const part = along.kind === 'floor' ? next.floors[along.id] : next.roofs[along.id]
      if (part) railing.along = { ...along, edge: mod(-along.edge, part.nodes.length) }
    }
  }
  selected.push(...shapes)
  placeRepeats(next, clip, placement, options, { wallPieces, fresh })
  // v48 (SPEC v48 rule 9): a copied follower names the copies; a part copied without its follower lets go of it.
  placeFollowers(next, clip, options.freshIds ? { ids: fresh, wallPieces } : null)
  // Pasted repeats count towards the house's copies too: past the cap, the paste is refused rather than drawn short.
  const copies = houseCopies(next)
  if (copies > HOUSE_COPY_MAX && copies > houseCopies(doc)) return { error: HOUSE_CAP_TEXT }

  for (const stair of Object.values(next.stairs)) {
    if (!selected.some((s) => s.kind === 'stair' && s.id === stair.id)) continue
    const trouble = stairProblem(next, stair)
    // Of all that moves it is the stair that does not fit.
    if (trouble) return { error: `A stair cannot stand there. ${trouble}` }
  }
  for (const color of [...clip.customColors].reverse()) next.customColors = rememberCustom(next.customColors, color as ColorRef)

  // v44 (SPEC v44 F7): an opening a move leaves where it may not stand stays, red (one left behind by its other walls).
  const result = edited(doc, next, 'keep')
  return 'error' in result ? result : { doc: next, selected }
}

/**
 * The clip's repeats in their new place (SPEC v12 rule 4): their steps turned and mirrored with the group, their
 * members renamed as the objects were (a wall by the pieces it landed as). A repeat whose members all stayed behind
 * goes. Any other repeat of the house keeps a member wall that was split or joined as it moved.
 */
function placeRepeats(
  next: HouseDoc,
  clip: Clip,
  placement: Placement,
  options: InsertOptions,
  { wallPieces, fresh }: { wallPieces: Map<Id, Id[]>; fresh: Map<string, Id> },
): void {
  const placed = (member: RepeatMember): RepeatMember[] => {
    if (member.kind === 'wall' && wallPieces.has(member.id)) return wallPieces.get(member.id)!.map((id) => ({ kind: 'wall', id }))
    const id = options.freshIds ? fresh.get(`${member.kind}:${member.id}`) : member.id
    return id !== undefined && Object.hasOwn(recordsOf(next, member.kind), id) ? [{ kind: member.kind, id }] : []
  }
  const own = new Set<Id>()
  for (const original of clip.repeats ?? []) {
    const id = options.freshIds ? crypto.randomUUID() : original.id
    own.add(id)
    const members = original.members.flatMap(placed)
    if (members.length === 0) {
      delete next.repeats[id]
      continue
    }
    // Lone doors and windows step along their wall, whichever way it now runs.
    const steps = original.members.every((m) => m.kind === 'opening') ? {} : { along: placeStep(original.along, placement), ...(original.across ? { across: placeStep(original.across, placement) } : {}) }
    next.repeats[id] = { ...structuredClone(original), id, members, ...steps }
  }
  if (options.freshIds) return
  for (const repeat of Object.values(next.repeats)) {
    if (own.has(repeat.id) || !repeat.members.some((m) => m.kind === 'wall' && wallPieces.has(m.id))) continue
    // A split as it landed may already have put the pieces in (keepInRepeats): each member once.
    const seen = new Set<string>()
    repeat.members = repeat.members
      .flatMap((m) => (m.kind === 'wall' && wallPieces.has(m.id) ? placed(m) : [m]))
      .filter((m) => !seen.has(`${m.kind}:${m.id}`) && Boolean(seen.add(`${m.kind}:${m.id}`)))
  }
}
