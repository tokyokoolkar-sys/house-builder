// One-commit finish edits. Every card edits a "part" (a wall side, a roof's slopes, a room's ceiling...)
// through the same two functions, so each change is one undo step for one object and one part (Q15).
import { BAND_DEFAULT, BAND_MAX, BAND_MIN, BAND_STEP, FLOOR_FINISH_KINDS, ROOF_FINISH_KINDS, STAIR_FINISH_KINDS, TRIM_FINISH_KINDS, WALL_FINISH_KINDS } from './constants'
import { editEach, given, patched, refusedText, shared, type Given, type Ids } from './editEach'
import { DEFAULT_FINISH, NATURAL, rememberCustom, withKind, type FinishFamily } from './finishes'
import { clearOwnSlabPaints, hasOwnSlabPaints, rimKey } from './slabPaint'
import { STYLE_COLOURS } from './stairStyles'
import { useHouse } from './store'
import { useUI } from './ui'
import { defaultFurnitureFinish } from '../features/furniture/furnitureKinds'
import { holdTextureScale, isCatalogId, mayPick, meanHex, sameFinish } from '../features/catalog/catalogRules'
import { catalogEntry } from '../features/catalog/catalogList'
import { hexTiled } from '../features/textures/hexRules'
import type { CatalogTexture, ColorRef, Finish, FloorFinishKind, HouseDoc, Id, PickedColours, RoofStyle, Side, Wall, WallFinish } from './types'

/** A finish as the cards handle it: any family's kind is a string here. */
export type AnyFinish = Finish<string>

/** One editable finish of one object. `read` and `write` find it again in whatever doc is current. */
export interface FinishPart {
  /** names the commits: "Wall finish", "Roof slopes colour" */
  title: string
  family: FinishFamily
  /** the kinds the card offers, in order */
  kinds: readonly string[]
  /** the finish now, or undefined when its object (or room) is gone */
  read: (doc: HouseDoc) => AnyFinish | undefined
  /** sets it on a draft, creating whatever holds it (a room's finish) when need be */
  write: (draft: HouseDoc, finish: AnyFinish) => void
  /** true while the doc stores nothing for it and `read` gives what stands in: then any pick is a change, even of that same finish */
  unset?: (doc: HouseDoc) => boolean
  /** v56: true while some of what the part covers wears a paint of its own beside `read`: then any pick is a change too */
  mixed?: (doc: HouseDoc) => boolean
  /**
   * v42: its stand-in is drawn whole, texture and all (a wall's ends wearing its outside face), so the card and a pick-up
   * show it so and a pick starts from it; left out, an unset part's stand-in counts without its texture (v40)
   */
  standInWhole?: true
  /** v57 (SPEC v57 rule 25): the parts it stands for, where several things are changed together: each takes a change as if it alone were selected */
  each?: readonly FinishPart[]
}

/** One part that stands for all of these: it shows the last one's, and a pick is given to each by itself. */
export const partsAsOne = (parts: readonly FinishPart[]): FinishPart => ({
  ...parts[parts.length - 1],
  each: parts,
  write: (draft, finish) => parts.forEach((one) => one.write(draft, finish)),
  mixed: (doc) => parts.some((one) => one.mixed?.(doc) === true) || shared(parts, (one) => one.read(doc)).mixed,
})

const natural = (family: FinishFamily) => NATURAL[family] as Record<string, ColorRef>

/** What a change makes of one part, from its finish as it counts for a pick and as `read` gives it; null leaves it as it is. */
type Next = (current: AnyFinish, one: FinishPart, read: AnyFinish) => AnyFinish | null

/** The finish each part it stands for takes, those left out that stay as they are. */
const changesOf = (doc: HouseDoc, part: FinishPart, next: Next): { one: FinishPart; finish: AnyFinish }[] =>
  (part.each ?? [part]).flatMap((one) => {
    const read = one.read(doc)
    if (!read) return []
    // v40: an unset part's stand-in (a slab edge showing the ceiling below) gives its kind and colour, not its texture;
    // v42: unless it is drawn whole.
    const unset = one.unset?.(doc) === true
    const current: AnyFinish = unset && !one.standInWhole ? { kind: read.kind, color: read.color } : read
    const finish = next(current, one, read)
    return finish === null || (!unset && !one.mixed?.(doc) && sameFinish(finish, current)) ? [] : [{ one, finish }]
  })

/** Commits `next` as the part's finish, with `color` remembered; false (and no commit) when nothing changes. */
function apply(part: FinishPart, label: string, next: Next, color?: ColorRef): boolean {
  const { doc, commit } = useHouse.getState()
  const changes = changesOf(doc, part, next)
  if (changes.length === 0) return false
  commit(label, (draft) => {
    for (const { one, finish } of changes) one.write(draft, { ...finish })
    if (color) draft.customColors = rememberCustom(draft.customColors, color)
  })
  return true
}

/** Switches the part's kind; its colour follows only when it was the old kind's own. */
export function setPartKind(part: FinishPart, kind: string): boolean {
  // Several may differ in what they offer: only a flat roof has membrane.
  const without = part.each?.filter(({ kinds }) => !kinds.includes(kind)) ?? []
  const changed = apply(part, `${part.title} finish`, (current, one) => (without.includes(one) ? null : withKind(current, kind, natural(one.family))))
  if (without.length > 0) useUI.getState().toast(refusedText(without.map(() => `that finish is not for ${without.length === 1 ? 'it' : 'them'}`), part.each!.length))
  return changed
}

/** Picks a colour for the part and keeps its kind (and texture). A custom colour goes to the front of the house's recent ones. */
export function setPartColor(part: FinishPart, color: ColorRef): boolean {
  return apply(part, `${part.title} colour`, (current) => ({ ...current, color }), color)
}

/** What a texture pick did: committed, nothing to commit, or refused because the house holds CATALOG_CAP ids. */
export type TexturePick = 'picked' | 'unchanged' | 'full'

/**
 * v40 (SPEC v40 rules 3-4): gives the part a catalog texture at scale 1 and no turn, its colour the texture's mean
 * (`mean`, linear, from the list) and its kind kept, as one commit; the mean is not added to the recent colours. Refused
 * ('full', no commit) when the house would then hold more than CATALOG_CAP ids, unless it uses this one already.
 */
export function setPartTexture(part: FinishPart, id: string, mean: readonly [number, number, number]): TexturePick {
  const { doc } = useHouse.getState()
  if (!isCatalogId(id)) return 'unchanged'
  const textured: Next = (_current, _one, { kind }) => ({ kind, color: meanHex(mean), texture: { id, scale: 1, turn: 0 } })
  const after = structuredClone(doc)
  for (const { one, finish } of changesOf(doc, part, textured)) one.write(after, finish)
  if (!mayPick(doc, after, id)) return 'full'
  return apply(part, `${part.title} texture`, textured) ? 'picked' : 'unchanged'
}

/** A change to the part's texture as one commit; false (and no commit) when it has none or nothing changes. The same one given back is no change. */
function applyTexture(part: FinishPart, label: string, change: (texture: CatalogTexture) => CatalogTexture | undefined): boolean {
  return apply(part, `${part.title} ${label}`, (finish, _one, read) => {
    const texture = read.texture && change(read.texture)
    if (!read.texture || texture === read.texture) return null
    const next: AnyFinish = { ...finish }
    if (texture) next.texture = texture
    else delete next.texture
    return next
  })
}

/** The texture's scale (Scale 2 draws it twice as big), held within 0.1..10 at two decimals. */
export function setPartTextureScale(part: FinishPart, scale: number): boolean {
  const held = holdTextureScale(scale)
  if (held === null) return false
  return applyTexture(part, 'texture scale', (texture) => ({ ...texture, scale: held }))
}

/** A quarter turn more ("Turn 90°"), back to none after four. */
export function turnPartTexture(part: FinishPart): boolean {
  return applyTexture(part, 'texture turn', (texture) => ({ ...texture, turn: ((texture.turn + 1) % 4) as CatalogTexture['turn'] }))
}

/**
 * v47 (SPEC v47 rule 13): hex tiling on or off as pressed, stored (rule 1); nothing when the surface already draws so
 * (its stored value, else its texture's default once the list is here).
 */
export function setPartTextureHex(part: FinishPart, on: boolean): boolean {
  return applyTexture(part, on ? 'hex tiling on' : 'hex tiling off', (texture) => {
    const entry = catalogEntry(texture.id)
    return (entry ? hexTiled(texture, entry) : texture.hex) === on ? texture : { ...texture, hex: on }
  })
}

/** Takes the texture off, leaving the kind and the colour. */
export function removePartTexture(part: FinishPart): boolean {
  return applyTexture(part, 'texture removed', () => undefined)
}

/** A part that lives in a field of a draft doc object. */
function part<T>(
  title: string,
  family: FinishFamily,
  kinds: readonly string[],
  find: (doc: HouseDoc) => T | undefined,
  get: (object: T) => AnyFinish | undefined,
  set: (object: T, finish: AnyFinish) => void,
): FinishPart {
  return {
    title,
    family,
    kinds,
    read: (doc) => {
      const object = find(doc)
      return object && get(object)
    },
    write: (draft, finish) => {
      const object = find(draft)
      if (object) set(object, finish)
    },
  }
}

const own = <T>(table: Record<Id, T>, id: Id): T | undefined => (Object.hasOwn(table, id) ? table[id] : undefined)

export const wallSidePart = (id: Id, side: Side): FinishPart =>
  part(
    'Wall',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.walls, id),
    (wall) => wall.finish[side],
    (wall, finish) => void (wall.finish[side] = finish as never),
  )

/** v16: a side's facade layer finish; undefined (so no edit) while that side has no layer. */
export const facadeSidePart = (id: Id, side: Side): FinishPart =>
  part(
    'Facade',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.walls, id),
    (wall) => wall.facade?.[side]?.finish,
    (wall, finish) => {
      const layer = wall.facade?.[side]
      if (layer) layer.finish = finish as never
    },
  )

/** A side's lower band finish; undefined (so no edit) while that side has no band. */
export const wallBandPart = (id: Id, side: Side): FinishPart =>
  part(
    'Lower band',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.walls, id),
    (wall) => wall.band?.[side]?.finish,
    (wall, finish) => {
      const band = wall.band?.[side]
      if (band) band.finish = finish as never
    },
  )

export const openingFramePart = (id: Id): FinishPart =>
  part(
    'Frame',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.openings, id),
    (opening) => opening.frame,
    (opening, finish) => void (opening.frame = finish as never),
  )

/** A door's leaf (or leaves). */
export const openingLeafPart = (id: Id): FinishPart =>
  part(
    'Door',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.openings, id),
    (opening) => opening.leaf,
    (opening, finish) => void (opening.leaf = finish as never),
  )

/** The top of a drawn floor or platform. v19: a selected floor's card offers the ground finishes too (`kinds`); Paint keeps the indoor ones. */
export const floorTopPart = (id: Id, kinds: readonly FloorFinishKind[] = FLOOR_FINISH_KINDS): FinishPart =>
  part(
    'Floor',
    'floor',
    kinds,
    (doc) => own(doc.floors, id),
    (floor) => floor.finish,
    (floor, finish) => void (floor.finish = finish as never),
  )

export const floorSidesPart = (id: Id): FinishPart =>
  part(
    'Platform sides',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.floors, id),
    (floor) => floor.sideFinish,
    (floor, finish) => void (floor.sideFinish = finish as never),
  )

/** Membrane is a flat roof's own kind, so only a flat roof offers it. */
export const roofSlopeKinds = (style: RoofStyle): readonly string[] =>
  style === 'flat' ? ROOF_FINISH_KINDS : ROOF_FINISH_KINDS.filter((kind) => kind !== 'membrane')

export const roofSlopesPart = (id: Id, style: RoofStyle): FinishPart =>
  part(
    'Roof slopes',
    'roof',
    roofSlopeKinds(style),
    (doc) => own(doc.roofs, id),
    (roof) => roof.slopes,
    (roof, finish) => void (roof.slopes = finish as never),
  )

export const roofEndsPart = (id: Id): FinishPart =>
  part(
    'Roof ends',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.roofs, id),
    (roof) => roof.ends,
    (roof, finish) => void (roof.ends = finish as never),
  )

/**
 * The ceiling's finish until one is picked. One object, never changed: a picker reads its part from the store as a
 * selector, and a read that returned a new object each time would re-render it without end (React's cached-snapshot error).
 */
export const DEFAULT_CEILING_FINISH: WallFinish = DEFAULT_FINISH.wall()

/** v17: a flat ceiling under a pitched roof (SPEC v17 rule 5); its finish is plaster until one is picked. */
export const roofCeilingPart = (id: Id): FinishPart =>
  part(
    'Ceiling',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.roofs, id),
    (roof) => roof.ceilingFinish ?? DEFAULT_CEILING_FINISH,
    (roof, finish) => void (roof.ceilingFinish = finish as never),
  )

/** v17: the rafters' and ridge beam's timber (SPEC v17 rule 6); only while the roof has beams. */
export const roofBeamsPart = (id: Id): FinishPart =>
  part(
    'Beams',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.roofs, id),
    (roof) => roof.beams?.finish,
    (roof, finish) => {
      if (roof.beams) roof.beams.finish = finish as never
    },
  )

export const columnPart = (id: Id): FinishPart =>
  part(
    'Column',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.columns, id),
    (column) => column.finish,
    (column, finish) => void (column.finish = finish as never),
  )

/** v55 (SPEC v55 rule 15): a colour a hand puts on a styled thing is its own from then on, whatever style comes after. */
const byHand = (picked: PickedColours | undefined, which: keyof PickedColours): PickedColours => ({ ...picked, [which]: true })

/** A stair's one finish; v55: with a style, its steps and handrail. */
export const stairPart = (id: Id): FinishPart =>
  part(
    'Stair',
    'stair',
    STAIR_FINISH_KINDS,
    (doc) => own(doc.stairs, id),
    (stair) => stair.finish,
    (stair, finish) => {
      stair.finish = finish as never
      if (stair.style) stair.picked = byHand(stair.picked, 'wood')
    },
  )

/** v55: all of a styled stair but its wood and glass; undefined (so no edit) for a Plain one, which has no such part. */
export const stairFramePart = (id: Id): FinishPart =>
  part(
    'Stair frame',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.stairs, id),
    (stair) => stair.style && (stair.frame ?? STYLE_COLOURS[stair.style].frame),
    (stair, finish) => {
      stair.frame = finish as never
      stair.picked = byHand(stair.picked, 'frame')
    },
  )

export const railingPart = (id: Id): FinishPart =>
  part(
    'Railing',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.voids, id),
    (shape) => shape.railingFinish,
    (shape, finish) => {
      shape.railingFinish = finish as never
      if (shape.railingStyle) shape.railingPicked = byHand(shape.railingPicked, 'frame')
    },
  )

/** v55: the handrail of an opening's styled railing; undefined (so no edit) for a Plain one, which is all one part. */
export const railingRailPart = (id: Id): FinishPart =>
  part(
    'Handrail',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.voids, id),
    (shape) => shape.railingStyle && (shape.railingRail ?? STYLE_COLOURS[shape.railingStyle].wood.trim),
    (shape, finish) => {
      shape.railingRail = finish as never
      shape.railingPicked = byHand(shape.railingPicked, 'wood')
    },
  )

/** v40: a railing drawn with the railing tool, its own finish (railingPart above is a void's edge railing). */
export const railingToolPart = (id: Id): FinishPart =>
  part(
    'Railing',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.railings, id),
    (railing) => railing.finish,
    (railing, finish) => {
      railing.finish = finish as never
      if (railing.style) railing.picked = byHand(railing.picked, 'frame')
    },
  )

/** v55: the handrail of a styled railing on its own, as railingRailPart is of an opening's. */
export const railingToolRailPart = (id: Id): FinishPart =>
  part(
    'Handrail',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.railings, id),
    (railing) => railing.style && (railing.rail ?? STYLE_COLOURS[railing.style].wood.trim),
    (railing, finish) => {
      railing.rail = finish as never
      railing.picked = byHand(railing.picked, 'wood')
    },
  )

/**
 * v18: a piece of furniture, all of it one part. A piece with no finish of its own is drawn in its room's default
 * (furnitureKinds), which the card shows; the first pick stores one.
 */
export const furniturePart = (id: Id): FinishPart => ({
  ...part(
    'Furniture',
    'trim',
    TRIM_FINISH_KINDS,
    (doc) => own(doc.furniture, id),
    (piece) => piece.finish ?? defaultFurnitureFinish(piece.kind),
    (piece, finish) => void (piece.finish = finish as never),
  ),
  unset: (doc) => own(doc.furniture, id)?.finish === undefined,
})

/** A free shape, all of it one part (SPEC v10 Q21): a solid wears it; a cut keeps it unused. */
export const shapePart = (id: Id): FinishPart =>
  part(
    'Shape',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.shapes, id),
    (shape) => shape.finish,
    (shape, finish) => void (shape.finish = finish as never),
  )

/** v42 (SPEC v42 P1, P3): a wall's two ends, or its top, as one part. */
export type WallSkinPart = 'ends' | 'top'

/**
 * v42 (SPEC v42 P3): a wall's ends or its top. `shown` is what it wears while unpainted (its outside face's finish); it
 * must give the same object for the same doc, as `read` is used as a store selector. It is drawn whole, texture and all.
 */
export const wallSkinPart = (id: Id, which: WallSkinPart, shown: (doc: HouseDoc, wall: Wall) => AnyFinish): FinishPart => ({
  ...part(
    which === 'ends' ? 'Wall ends' : 'Wall top',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => own(doc.walls, id),
    (wall) => wall[which],
    (wall, finish) => void (wall[which] = finish as never),
  ),
  read: (doc) => {
    const wall = own(doc.walls, id)
    return wall && (wall[which] ?? shown(doc, wall))
  },
  unset: (doc) => own(doc.walls, id)?.[which] === undefined,
  standInWhole: true,
})

/** Back to "Same as outside": removes the walls' own ends or top finish. No commit when none has one. */
export const resetWallSkin = (ids: Ids, which: WallSkinPart): boolean =>
  editEach(which === 'ends' ? 'Wall ends reset' : 'Wall top reset', 'wall', ids, (wall) => patched(wall, { [which]: undefined })).length > 0

/** The level whose slab can have an edge finish: any but the ground. */
const upperLevel = (doc: HouseDoc, id: Id) => doc.levels.slice(1).find((level) => level.id === id)

/** What a part wears while it has no paint of its own: it must give the same object for the same doc, as `read` is used as a store selector. */
type Shown = (doc: HouseDoc) => AnyFinish

/**
 * v56 (SPEC v56 rules 2 to 4): the paint of one slab's edge or one hole's rim. While it has none a pick-up gives `shown`, texture and all:
 * what is seen there.
 */
const slabPaintPart = <T>(title: string, find: (doc: HouseDoc) => T | undefined, get: (object: T) => WallFinish | undefined, set: (object: T, finish: WallFinish) => void, shown: Shown): FinishPart => ({
  ...part(title, 'wall', WALL_FINISH_KINDS, find, get, (object, finish) => set(object, finish as WallFinish)),
  read: (doc) => {
    const object = find(doc)
    return object && (get(object) ?? shown(doc))
  },
  unset: (doc) => {
    const object = find(doc)
    return !object || !get(object)
  },
  standInWhole: true,
})

/** v56: the edge and underside of a flat drawn floor upstairs. */
export const floorEdgePart = (id: Id, shown: Shown): FinishPart =>
  slabPaintPart('Slab edge', (doc) => own(doc.floors, id), (floor) => floor.edge, (floor, finish) => void (floor.edge = finish), shown)

/** v56: the rim of a drawn opening, and of a stair's. */
export const voidRimPart = (id: Id, shown: Shown): FinishPart =>
  slabPaintPart('Rim', (doc) => own(doc.voids, id), (shape) => shape.rim, (shape, finish) => void (shape.rim = finish), shown)
export const stairRimPart = (id: Id, shown: Shown): FinishPart =>
  slabPaintPart('Rim', (doc) => own(doc.stairs, id), (stair) => stair.rim, (stair, finish) => void (stair.rim = finish), shown)

/** v56: the rim of the hole a cut makes in the slab of this level. */
export const cutRimPart = (id: Id, levelId: Id, shown: Shown): FinishPart => {
  // The key is read from the doc at hand: a level added under it moves it.
  const find = (doc: HouseDoc) => {
    const shape = own(doc.shapes, id)
    return shape?.mode === 'cut' ? { shape, key: rimKey(doc, shape.levelId, levelId) } : undefined
  }
  return slabPaintPart('Rim', find, ({ shape, key }) => shape.rims?.[key], ({ shape, key }, finish) => void (shape.rims = { ...shape.rims, [key]: finish }), shown)
}

/** The edge of the slab a level stands on, all of it as one part. `shown` is what it wears while unset. */
export const slabEdgePart = (levelId: Id, shown: Shown): FinishPart => ({
  ...part(
    'Slab edge',
    'wall',
    WALL_FINISH_KINDS,
    (doc) => upperLevel(doc, levelId),
    (level) => level.slabEdge,
    (level, finish) => void (level.slabEdge = finish as never),
  ),
  read: (doc) => {
    const level = upperLevel(doc, levelId)
    return level && (level.slabEdge ?? shown(doc))
  },
  unset: (doc) => !upperLevel(doc, levelId)?.slabEdge,
})

/** v56 (SPEC v56 rule 4): the storey card's Slab edge: every edge and rim on the storey, those with a paint of their own too. */
export const storeySlabEdgePart = (levelId: Id, shown: Shown): FinishPart => {
  const edge = slabEdgePart(levelId, shown)
  return {
    ...edge,
    write: (draft, finish) => {
      clearOwnSlabPaints(draft, levelId)
      edge.write(draft, finish)
    },
    mixed: (doc) => hasOwnSlabPaints(doc, levelId),
  }
}

/** Whether anything on this storey's slabs is painted: the storey's edge, or an edge or a rim alone. */
export const slabEdgePainted = (doc: HouseDoc, levelId: Id): boolean => {
  const level = upperLevel(doc, levelId)
  return !!level && (!!level.slabEdge || hasOwnSlabPaints(doc, levelId))
}

/**
 * Back to "Same as walls and ceiling": takes off the level's edge finish and, v56, every single edge's and rim's of its own.
 * No commit when nothing there is painted.
 */
export function resetSlabEdge(levelId: Id): boolean {
  const { doc, commit } = useHouse.getState()
  if (!slabEdgePainted(doc, levelId)) return false
  commit('Slab edge reset', (draft) => {
    delete upperLevel(draft, levelId)!.slabEdge
    clearOwnSlabPaints(draft, levelId)
  })
  return true
}

const roundTenth = (value: number) => Math.round(value * 10) / 10

/** A side of a wall, or of several each its own ("outside"). */
export type SideOf = Side | ((id: Id) => Side)
const sideOf = (side: SideOf, id: Id): Side => (typeof side === 'function' ? side(id) : side)

/** Turns a side's lower band on (brick, 1.0 m) or off. No commit when it already is so. */
export const setBand = (ids: Ids, side: SideOf, on: boolean): boolean =>
  editEach(`Lower band ${on ? 'on' : 'off'}`, 'wall', ids, (wall) => {
    const at = sideOf(side, wall.id)
    if (Boolean(wall.band?.[at]) === on) return wall
    if (on) return { ...wall, band: { ...wall.band, [at]: { height: BAND_DEFAULT, finish: { kind: 'brick', color: NATURAL.wall.brick } } } }
    const band = { ...wall.band }
    delete band[at]
    // Both sides gone: the wall has no band at all.
    return patched(wall, { band: band.left || band.right ? band : undefined })
  }).length > 0

/** Sets a band's height, held within BAND_MIN..BAND_MAX; a wall without one there is left alone. No commit when it is already so. */
export const setBandHeight = (ids: Ids, side: SideOf, value: Given<number>): boolean =>
  editEach('Lower band height', 'wall', ids, (wall) => {
    const at = sideOf(side, wall.id)
    const band = wall.band?.[at]
    if (!band) return wall
    const height = roundTenth(Math.min(BAND_MAX, Math.max(BAND_MIN, given(value, band.height))))
    return { ...wall, band: { ...wall.band, [at]: { ...band, height } } }
  }).length > 0

/** One step taller or shorter, within BAND_MIN..BAND_MAX. */
export const stepBand = (ids: Ids, side: SideOf, direction: 1 | -1): boolean => setBandHeight(ids, side, (own) => own + direction * BAND_STEP)
