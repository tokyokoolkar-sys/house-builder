// What the brush does, free of the scene: which doc field a hit part is, what finish it takes, and
// the one commit of a stroke. The doc fields themselves are the cards' own (core/finishEdit).
import {
  columnPart,
  cutRimPart,
  facadeSidePart,
  floorEdgePart,
  floorSidesPart,
  floorTopPart,
  openingFramePart,
  openingLeafPart,
  railingPart,
  railingRailPart,
  railingToolPart,
  railingToolRailPart,
  roofEndsPart,
  roofSlopesPart,
  shapePart,
  slabEdgePart,
  stairFramePart,
  stairPart,
  stairRimPart,
  voidRimPart,
  wallBandPart,
  wallSidePart,
  type AnyFinish,
  type FinishPart,
} from '../../core/finishEdit'
import { rememberCustom, type FinishFamily } from '../../core/finishes'
import { SLAB_THICKNESS } from '../../core/constants'
import { levelIndex } from '../../core/levels'
import type { PartName, PickTag } from '../../core/pick'
import { useHouse } from '../../core/store'
import { lockedIn } from '../../core/visibility'
import { virtualOf } from '../../core/virtual'
import type { CatalogTexture, ColorRef, HouseDoc, Id, Selection, Side, Vec2, WallFinish } from '../../core/types'
import { hostLayer, screenHost, wallHost, type PatternHost } from '../facade/card/patternHost'
import { mayPick, sameFinish, untextured } from '../catalog/catalogRules'
import { floorEdge, interiorPoints, roomEdge, slabEdgeFinish } from '../finishes/roomFinishes'
import type { SlabFace } from '../floors/slabFaces'
import { roomPart, type RoomPartName } from '../rooms/roomEdit'
import { DEFAULT_ROOM, roomAt, roomFinishFor, roomSelectionAt } from '../rooms/roomFinish'
import { keyOf, membersOf } from '../shapes/join/joins'
import { roomsFor } from '../walls/useRooms'
import { facePart, stripWall } from '../walls/wallShape'
import { wallSkinOf } from '../walls/wallSkinPart'

/** v41: a Poly Haven texture on the brush, with the colour it paints (the list's mean, or the part's it was picked up from). */
export interface BrushTexture extends CatalogTexture {
  color: ColorRef
}

export interface Brush {
  /** the group the kind was picked from: it decides the card's tiles, not what can be painted */
  family: FinishFamily
  kind: string
  color: ColorRef
  /** every part keeps its own kind */
  colourOnly: boolean
  /** v41 (SPEC v41): while set, a stroke paints this texture in its own colour and every part keeps its kind */
  texture?: BrushTexture
}

/** One part under the pointer: of an object, or of a level (its slab edge, which nothing selects). */
export type Target = {
  /** the same for the same part of the same object, so a stroke counts it once */
  key: string
  part: PartName
  finish: FinishPart
} & ({ selection: Selection } | { levelId: Id })

/** The colours of a host's pattern parts (a wall side's, v36 a screen's), or undefined while it has no pattern layer. */
function patternColours(doc: HouseDoc, host: PatternHost): ColorRef[] | undefined {
  const layer = hostLayer(doc, host)
  return layer?.kind === 'pattern' ? (layer.pattern?.cell.parts ?? []).map((part) => part.material.color) : undefined
}

/** Parts whose kind is none the brush paints (a pattern's): picking one up takes only its colour. */
const colourOnlyParts = new WeakSet<FinishPart>()

/** v41: parts that draw no texture (a facade screen or pattern, SPEC v40 rule 5): a texture stroke leaves them alone. */
const noTextureParts = new WeakSet<FinishPart>()

/** Whether a part can wear a texture (SPEC v41): every part but a facade screen or pattern (a wall's or a screen railing's). */
export const takesTexture = (target: Target): boolean => !noTextureParts.has(target.finish)

/**
 * v36 (SPEC v36 rule 8): a pattern layer is painted as a frame is, all at once: the brush's colour goes to every part's
 * material (each keeps its kind: no finish kind is a part material's), in the stroke's one commit. It reads as its
 * first part's colour, and while its parts differ any colour is a change. A layer with no parts has nothing to paint.
 * Picked up, it gives its colour and leaves the brush's kind. v36 (SPEC v36 rule 14): a screen's pattern is painted so.
 */
const patternPart = (host: PatternHost): FinishPart => {
  const part: FinishPart = {
  title: 'Facade',
  family: 'trim',
  kinds: [],
  read: (doc) => {
    const colours = patternColours(doc, host)
    return colours?.length ? { kind: 'pattern', color: colours[0] } : undefined
  },
  write: (draft, finish) => {
    for (const one of hostLayer(draft, host)?.pattern?.cell.parts ?? []) one.material.color = finish.color
  },
  unset: (doc) => new Set(patternColours(doc, host)).size > 1,
  }
  colourOnlyParts.add(part)
  noTextureParts.add(part)
  return part
}

/** What a pick-up loads: always the texture, so a part without one takes the brush's off (a merge would keep it). */
type PickedUp = { color: ColorRef; texture: BrushTexture | undefined } & Partial<Pick<Brush, 'family' | 'kind'>>

/**
 * What picking a part up loads into the brush: its finish's family, kind, colour and (v41) texture, or no texture; only its
 * colour, and no texture, for a part whose kind is none the brush paints (a pattern layer's). An unset part's stand-in
 * and a part that draws no texture come untextured, as their cards show them. Null when it has no finish.
 */
export function pickedUp(doc: HouseDoc, target: Target): PickedUp | null {
  const read = target.finish.read(doc)
  if (!read) return null
  // A part drawing no texture (a screen whose saved finish holds one) gives what its card shows, as an unset stand-in
  // does unless it is drawn whole (v42: a wall's ends).
  const standIn = target.finish.unset?.(doc) === true && !target.finish.standInWhole
  const finish = standIn || noTextureParts.has(target.finish) ? untextured(read) : read
  if (colourOnlyParts.has(target.finish)) return { color: finish.color, texture: undefined }
  const texture = finish.texture ? { ...finish.texture, color: finish.color } : undefined
  return { family: target.finish.family, kind: finish.kind, color: finish.color, texture }
}

/** A side's facade layer: a pattern's parts, or an old kind's finish (a screen's drawing no texture, SPEC v40 rule 5). */
function facadePart(doc: HouseDoc, id: Id, side: Side): FinishPart {
  const kind = doc.walls[id]?.facade?.[side]?.kind
  if (kind === 'pattern') return patternPart(wallHost(id, side))
  const part = facadeSidePart(id, side)
  if (kind === 'screen') noTextureParts.add(part)
  return part
}

function finishPartFor(doc: HouseDoc, selection: Selection, part: PartName): FinishPart | null {
  const { kind, id } = selection
  switch (kind) {
    case 'wall':
      if (part === 'sideA') return wallSidePart(id, 'left')
      if (part === 'sideB') return wallSidePart(id, 'right')
      if (part === 'bandA') return wallBandPart(id, 'left')
      if (part === 'facadeA') return facadePart(doc, id, 'left')
      if (part === 'facadeB') return facadePart(doc, id, 'right')
      // v42 (SPEC v42 P3): its ends and its top.
      if (part === 'ends' || part === 'top') return wallSkinOf(id, part)
      return part === 'bandB' ? wallBandPart(id, 'right') : null
    case 'opening':
      if (part === 'door') return openingLeafPart(id)
      return part === 'frame' ? openingFramePart(id) : null
    case 'floor':
      if (part === 'top') return floorTopPart(id)
      return part === 'sides' ? floorSidesPart(id) : null
    case 'roof': {
      const roof = doc.roofs[id]
      if (!roof) return null
      if (part === 'slopes') return roofSlopesPart(id, roof.style)
      return part === 'ends' ? roofEndsPart(id) : null
    }
    case 'column':
      return part === 'body' ? columnPart(id) : null
    case 'stair':
      // v55 (SPEC v55 rule 15): a styled one's 'body' is its wood, its 'frame' the rest; so are a styled railing's.
      if (part === 'frame') return stairFramePart(id)
      return part === 'body' ? stairPart(id) : null
    case 'void':
      if (doc.voids[id]?.railingStyle) return part === 'body' ? railingRailPart(id) : part === 'frame' ? railingPart(id) : null
      return part === 'body' ? railingPart(id) : null
    case 'room':
      return part === 'floor' || part === 'ceiling' ? roomPart(selection, part) : null
    case 'repeat':
      // A repeat's copies are painted through their members (v12, the repeat track).
      return null
    case 'railing':
      if (doc.railings[id]?.style) return part === 'body' ? railingToolRailPart(id) : part === 'frame' ? railingToolPart(id) : null
      // v15 track R: a railing's parts are not painted yet. v36: a screen's pattern is, all of it at once.
      return part === 'body' && doc.railings[id]?.kind === 'screen' ? patternPart(screenHost(id)) : null
    case 'furniture':
      // v18 rule 3: paint ignores furniture.
      return null
    case 'shape':
      // A solid is one part; a cut's finish is never shown, so the brush leaves it (SPEC v10 Q21).
      return part === 'body' && doc.shapes[id]?.mode === 'solid' ? shapePart(id) : null
  }
}

/** Whether a slab is glass, sides and all: no single paint shows on it. */
function glassSlab(doc: HouseDoc, tag: PickTag): boolean {
  if (!('room' in tag)) return tag.selection.kind === 'floor' && doc.floors[tag.selection.id]?.finish.kind === 'glass'
  const { levelId, id } = tag.room
  const room = roomsFor(doc, levelId).find((one) => one.id === id)
  return !!room && roomFinishFor(doc, levelId, room)?.floor.kind === 'glass'
}

/** The room a slab is drawn for, by its own selection: not looked for at the hit point, as an outer edge stands outside every room's outline. */
function slabRoom(doc: HouseDoc, levelId: Id, id: Id | undefined) {
  const rooms = roomsFor(doc, levelId)
  const room = rooms.find((one) => one.id === id)
  // In it, and in no smaller room inside it.
  const spot = room && interiorPoints(room.polygon).find((point) => roomAt(rooms, point) === room)
  const selection = spot && roomSelectionAt(doc, levelId, spot)
  return room && selection ? { room, selection } : null
}

/** What the edge of this slab wears where no wall stands on it, as its rims do without a paint of their own. */
function edgeShown(doc: HouseDoc, tag: PickTag): ((now: HouseDoc) => WallFinish) | null {
  if ('room' in tag) {
    const { levelId, id } = tag.room
    return (now) => {
      const room = roomsFor(now, levelId).find((one) => one.id === id)
      return room ? roomEdge(now, levelId, room).finish : DEFAULT_ROOM.ceiling
    }
  }
  const { kind, id } = tag.selection
  if (kind !== 'floor' || !doc.floors[id]) return null
  return (now) => (now.floors[id] ? floorEdge(now, now.floors[id]).finish : DEFAULT_ROOM.ceiling)
}

/** The level a slab is of: none on the ground, which has no slab. */
function slabLevel(doc: HouseDoc, tag: PickTag): Id | null {
  const levelId = 'room' in tag ? tag.room.levelId : tag.selection.kind === 'floor' ? doc.floors[tag.selection.id]?.levelId : undefined
  return levelId !== undefined && levelIndex(doc, levelId) > 0 ? levelId : null
}

/** The object a face of a slab is painted on, when it is another than the slab: a repeat's copy as the member it copies. */
export function faceOwner(face: SlabFace): Exclude<Selection, { kind: 'room' }> | null {
  return face.kind === 'edge' ? null : ({ kind: face.kind, id: virtualOf(face.id)?.memberId ?? face.id } as Exclude<Selection, { kind: 'room' }>)
}

/** The name of a slab's own edge among the brush's targets. */
const edgeKey = (tag: PickTag): string => ('room' in tag ? `room:${tag.room.levelId}/${tag.room.id}:slabEdge` : `floor:${tag.selection.id}:slabEdge`)

/** Whether a target paints this face of a slab (slabTargetAt, but told by name first: a stroke asks it of every slab there is). */
export function paintsFace(doc: HouseDoc, target: Target & { selection: Selection }, tag: PickTag, face: SlabFace): boolean {
  const owner = faceOwner(face)
  if (!owner) return target.key === edgeKey(tag)
  const { selection } = target
  return selection.kind === owner.kind && selection.id === owner.id && slabTargetAt(doc, tag, face)?.key === target.key
}

/**
 * v56 (SPEC v56 rule 4): what the brush paints on one face of a slab: a rim, the side of the wall whose paint an edge wears, or the
 * edge of that slab alone, its underside with it. A glass slab's sides show no paint: it reaches the storey's, as before.
 */
export function slabTargetAt(doc: HouseDoc, tag: PickTag, face: SlabFace = { kind: 'edge' }): Target | null {
  const levelId = slabLevel(doc, tag)
  const shown = edgeShown(doc, tag)
  if (!levelId || !shown) return null
  if (glassSlab(doc, tag)) return slabEdgeTarget(doc, tag)
  const target = ((): Target | null => {
    const owner = faceOwner(face)
    if (owner && face.kind === 'wall') {
      const wall = doc.walls[owner.id]
      const part = wall && facePart(stripWall(wall), face.side, SLAB_THICKNESS)
      const finish = part && finishPartFor(doc, owner, part)
      return finish ? { key: `wall:${owner.id}:${part}`, part, selection: owner, finish } : null
    }
    if (owner?.kind === 'void') return { key: `void:${owner.id}:rim`, part: 'rim', selection: owner, finish: voidRimPart(owner.id, shown) }
    if (owner?.kind === 'stair') return { key: `stair:${owner.id}:rim`, part: 'rim', selection: owner, finish: stairRimPart(owner.id, shown) }
    if (owner?.kind === 'shape') return { key: `shape:${owner.id}:rim:${levelId}`, part: 'rim', selection: owner, finish: cutRimPart(owner.id, levelId, shown) }
    if (!('room' in tag)) return { key: edgeKey(tag), part: 'slabEdge', selection: tag.selection, finish: floorEdgePart(tag.selection.id, shown) }
    const found = slabRoom(doc, levelId, tag.room.id)
    return found && { key: edgeKey(tag), part: 'slabEdge', selection: found.selection, finish: roomPart(found.selection, 'edge') }
  })()
  return target?.finish.read(doc) ? target : null
}

/**
 * The slab edge of the level a hit slab belongs to, all of it. While unset it reads as what the hit piece wears.
 */
function slabEdgeTarget(doc: HouseDoc, tag: PickTag): Target | null {
  let levelId: Id | undefined
  let shown: (now: HouseDoc) => WallFinish = () => DEFAULT_ROOM.ceiling
  if ('room' in tag) {
    const { levelId: level, id } = tag.room
    const polygon = roomsFor(doc, level).find((room) => room.id === id)?.polygon
    if (polygon) shown = (now) => slabEdgeFinish(now, level, polygon)
    levelId = level
  } else if (tag.selection.kind === 'floor') {
    // A drawn floor's slab wears chalk until the level's edge is set.
    levelId = doc.floors[tag.selection.id]?.levelId
  }
  if (!levelId) return null
  const finish = slabEdgePart(levelId, shown)
  return finish.read(doc) ? { key: `level:${levelId}:slabEdge`, part: 'slabEdge', levelId, finish } : null
}

/** Whether a hit lies on a locked object: the brush leaves its parts alone and says so (SPEC v14 rule 14). A room is never locked. */
export function isLockedHit(doc: HouseDoc, tag: PickTag): boolean {
  return !('room' in tag) && lockedIn(doc, tag.selection)
}

/** The part a hit names, or null when it is nothing the brush can paint. `at` is the hit point. */
export function targetAt(doc: HouseDoc, tag: PickTag, part: PartName | undefined, at: Vec2): Target | null {
  if (!part) return null
  if (part === 'slabEdge') return slabTargetAt(doc, tag)
  let selection: Selection
  let object: Id
  if ('room' in tag) {
    const { levelId } = tag.room
    const found = roomSelectionAt(doc, levelId, at)
    if (!found) return null
    selection = found
    // An unpinned room gets a fresh selection id on every hit, so the derived room names it.
    object = `${levelId}/${roomAt(roomsFor(doc, levelId), at)!.id}`
  } else {
    selection = tag.selection
    object = selection.id
  }
  const finish = finishPartFor(doc, selection, part)
  if (!finish?.read(doc)) return null
  return { key: `${selection.kind}:${object}:${part}`, part, selection, finish }
}

const WALL_LABELS: Partial<Record<PartName, string>> = {
  sideA: 'Side A',
  sideB: 'Side B',
  bandA: 'Lower band A',
  bandB: 'Lower band B',
  facadeA: 'Facade · Side A',
  facadeB: 'Facade · Side B',
  ends: 'Ends',
  top: 'Top',
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

/**
 * The label by the pointer: "Wall · Side B", "Door · Frame", "Column", "Level 1 · Slab edge"; v41: with a texture on the
 * brush, a part that takes none says so ("Facade · Side B · no texture").
 */
export function partLabel(doc: HouseDoc, target: Target, brush?: Pick<Brush, 'texture'>): string {
  const name = partName(doc, target)
  return brush?.texture && !takesTexture(target) ? `${name} · no texture` : name
}

/** v55: a styled railing's two parts. */
const railingLabel = (part: PartName) => (part === 'frame' ? 'Railing · Frame' : 'Railing · Handrail')

function partName(doc: HouseDoc, target: Target): string {
  // The number is the one the level picker shows.
  if (!('selection' in target)) return `Level ${levelIndex(doc, target.levelId)} · Slab edge`
  const { selection, part } = target
  if (part === 'slabEdge') return `${capital(selection.kind)} · Slab edge`
  if (part === 'rim') return `${selection.kind === 'void' ? 'Opening' : selection.kind === 'shape' ? 'Cut' : 'Stair'} · Rim`
  switch (selection.kind) {
    case 'wall':
      // A facade layer's part is named by its own label (SPEC v16 rule 14).
      return part.startsWith('facade') ? WALL_LABELS[part]! : `Wall · ${WALL_LABELS[part]}`
    case 'opening': {
      const fill = doc.openings[selection.id]?.fill
      return `${fill === 'glass' ? 'Window' : 'Door'} · ${capital(part)}`
    }
    case 'floor':
      // A flat drawn floor is no platform.
      return doc.floors[selection.id]?.height ? `Platform · ${capital(part)}` : 'Floor'
    case 'roof':
    case 'room':
      return `${capital(selection.kind)} · ${capital(part)}`
    case 'stair':
      // A spiral is drawn Plain whatever its style (rule 14).
      if (!doc.stairs[selection.id]?.style || doc.stairs[selection.id].kind === 'spiral') return 'Stair'
      return part === 'frame' ? 'Stair · Frame' : 'Stair · Steps and handrail'
    case 'void':
      return doc.voids[selection.id]?.railingStyle ? railingLabel(part) : 'Railing'
    case 'railing':
      if (doc.railings[selection.id]?.style) return railingLabel(part)
      return doc.railings[selection.id]?.kind === 'screen' ? 'Screen' : 'Railing'
    default:
      return capital(selection.kind)
  }
}

/**
 * What a part showing `current` becomes under the brush; a kind it cannot take leaves its own. v41: a texture on the brush
 * goes on in its colour, the part keeping its kind (each part gets its own texture object: the doc is a tree).
 */
export function painted(brush: Brush, current: AnyFinish, kinds: readonly string[]): AnyFinish {
  if (brush.texture) {
    const { id, scale, turn, hex, color } = brush.texture
    return { kind: current.kind, color, texture: { id, scale, turn, ...(hex === undefined ? {} : { hex }) } }
  }
  const keep = brush.colourOnly || !kinds.includes(brush.kind)
  return { kind: keep ? current.kind : brush.kind, color: brush.color }
}

/** A joined shape's part is painted on every member of its join (SPEC v16 rule 17): their targets join the stroke's. */
function withJoinMembers(doc: HouseDoc, targets: readonly Target[]): Target[] {
  const out = [...targets]
  for (const target of targets) {
    if (!('selection' in target) || target.selection.kind !== 'shape') continue
    const { id } = target.selection
    const key = doc.shapes[id] && keyOf(doc.shapes[id])
    if (key === undefined) continue
    for (const member of membersOf(doc, key)) {
      if (member.id === id) continue
      const finish = finishPartFor(doc, { kind: 'shape', id: member.id }, target.part)
      if (finish) out.push({ key: `shape:${member.id}:${target.part}`, part: target.part, selection: { kind: 'shape', id: member.id }, finish })
    }
  }
  return out
}

const roomPartName = (part: PartName): RoomPartName => (part === 'slabEdge' ? 'edge' : (part as RoomPartName))

/** What a stroke did: committed, nothing to commit, or (v41) refused because it would bring the house a 17th texture. */
export type StrokeResult = 'painted' | 'unchanged' | 'full'

/**
 * Paints every part of a stroke in one commit, "Paint N parts" ("Paint 1 part"); nothing that would change = no commit.
 * v41: with a texture on the brush, parts that take none are left out, the texture's colour is not remembered as a recent
 * colour, and the whole stroke is refused when it would leave the house holding more ids than the cap (SPEC v40 rule 4).
 */
export function paintStroke(hits: readonly Target[], brush: Brush): StrokeResult {
  const { doc, commit } = useHouse.getState()
  const targets = withJoinMembers(doc, hits)
  const changes = new Map<string, { target: Target; finish: AnyFinish }>()
  // Two parts of one unpinned room must share one new record, so they share the first hit's selection.
  const rooms = new Map<string, Selection>()
  for (let target of targets) {
    if (changes.has(target.key)) continue
    if (brush.texture && !takesTexture(target)) continue
    if ('selection' in target && target.selection.kind === 'room') {
      const object = target.key.slice(0, target.key.lastIndexOf(':'))
      const first = rooms.get(object)
      if (!first) rooms.set(object, target.selection)
      else if (first.kind === 'room') target = { ...target, finish: roomPart(first, roomPartName(target.part)) }
    }
    const current = target.finish.read(doc)
    if (!current) continue
    const finish = painted(brush, current, target.finish.kinds)
    // v40: sameFinish compares the texture too, so a brush of a textured part's own kind and colour takes the texture off.
    if (target.finish.unset?.(doc) || !sameFinish(finish, current)) changes.set(target.key, { target, finish })
  }
  if (!changes.size) return 'unchanged'
  const write = (draft: HouseDoc) => {
    for (const { target, finish } of changes.values()) target.finish.write(draft, { ...finish })
    if (!brush.texture) draft.customColors = rememberCustom(draft.customColors, brush.color)
  }
  if (brush.texture) {
    const after = structuredClone(doc)
    write(after)
    if (!mayPick(doc, after, brush.texture.id)) return 'full'
  }
  commit(changes.size === 1 ? 'Paint 1 part' : `Paint ${changes.size} parts`, write)
  return 'painted'
}
