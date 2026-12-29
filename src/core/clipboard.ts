// Copy, paste, duplicate and select all (SPEC v8 Q5, Q16, Q17, Q24, Q26). The clipboard holds text;
// what is read back is checked as a save is, and a group waits in usePlacing until a click lands it.
import { isAttached } from '../features/shapes/attach'
import { sizeProblem } from '../features/openings/placement'
import { GROUND_LEVEL_ID } from './constants'
import { emptyDoc } from './doc'
import { clipShapes, extractGroup, isEmptyClip, type Clip } from './group'
import { cancelPlacing, goWithWalls, startPlacing, usePlacing, WITH_THEIR_WALL } from './groupActions'
import { levelIndex } from './levels'
import { parseDoc } from './save'
import { useHouse } from './store'
import { holdFinishes, holdGlass } from '../features/openings/heldGlass'
import { THIN } from '../features/glass/glassUnit'
import type { HouseDoc, Id, Opening, OpeningSpec, Selection, ShapeHost, ShapeThrough, Wall } from './types'
import { useUI } from './ui'
import { recordsOf } from './collections'

/** v16: an opening's outline (shape and rise), kept only where it is set; a rectangle has neither. */
const outlineOf = ({ shape, rise }: OpeningSpec): Pick<OpeningSpec, 'shape' | 'rise'> => ({
  ...(shape !== undefined && { shape }),
  ...(rise !== undefined && { rise }),
})

/** A door or window copied on its own: what it is, without where it sat (SPEC v8 Q24). */
export type LoneOpening = OpeningSpec & Pick<Opening, 'flip' | 'frame' | 'leaf' | 'depth' | 'glass' | 'glazing' | 'unit'>
export type Parsed = { clip: Clip } | { opening: LoneOpening }

/** Since v10 the clipboard can hold free shapes, which only a version 7 save has. */
// v15: the clip carries railings, so it is written as a version 11 save's parts are (a clip is read the same way).
// v16: and as a version 12 save's are (openings with shapes, walls with facades, shapes with joins).
// v17: and as a version 13 save's are (roofs with ceilings, beams, mansard breaks and dormers, walls low).
// v18: and as a version 14 save's are (furniture).
const HEADER = { houseBuilderClip: 1, docVersion: 14 } as const
const NOTHING = 'Nothing to paste'
/** No wall is this tall, so no pasted door or window needs to be. */
const MAX_PASTED_HEIGHT = 100
const KINDS = ['walls', 'openings', 'floors', 'roofs', 'columns', 'railings', 'stairs', 'voids', 'rooms', 'shapes', 'attached', 'repeats', 'furniture', 'followers'] as const
/** Kinds a clip copied before they existed leaves out: none of them, then. */
const NEWER_KINDS: readonly (typeof KINDS)[number][] = ['shapes', 'attached', 'repeats', 'railings', 'furniture', 'followers']

const leftOutMessage = (n: number) =>
  n === 1 ? "1 door or window left out: its wall wasn't selected" : `${n} doors and windows left out: their walls weren't selected`

/** The group as clipboard text, or null when there is nothing in it to copy. */
export function copyText(doc: HouseDoc, selected: readonly Selection[]): { text: string; leftOut: number } | null {
  // A new copy lets go of the glass a paste held (SPEC v21 rule U2b): a window placed after it starts at the default.
  holdGlass(null)
  const [first] = selected
  if (selected.length === 1 && first.kind === 'opening') {
    const found = doc.openings[first.id]
    if (!found) return null
    const { width, height, sill, fill, style, panes, flip, frame, leaf, depth, glass, glazing, unit } = found
    // v21: the glass goes with the window (SPEC v21 rule U2b); a window with none copies none.
    // v25: and so does its glazing (SPEC V9), when it is set; v34: and its glass unit (SPEC v34 rule 9).
    const opening: LoneOpening = {
      width,
      height,
      sill,
      fill,
      style,
      panes,
      flip,
      frame,
      leaf,
      ...(depth && { depth }),
      ...(glass && { glass }),
      ...(glazing && { glazing }),
      ...(unit && { unit }),
      ...outlineOf(found),
    }
    return { text: JSON.stringify({ ...HEADER, opening }), leftOut: 0 }
  }
  const { clip, leftOut } = extractGroup(doc, selected, { copy: true })
  if (isEmptyClip(clip)) {
    if (leftOut > 0) useUI.getState().toast(goWithWalls(selected) ? WITH_THEIR_WALL : leftOutMessage(leftOut))
    return null
  }
  return { text: JSON.stringify({ ...HEADER, clip }), leftOut }
}

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

const checked = (doc: object): HouseDoc | null => {
  const parsed = parseDoc(JSON.stringify(doc))
  return parsed instanceof Error ? null : parsed
}

function readOpening(value: unknown): LoneOpening | null {
  if (!isObject(value)) return null
  // A save's opening needs a wall to stand on, so it gets a stand-in one.
  const wall: Wall = {
    id: 'w',
    levelId: GROUND_LEVEL_ID,
    a: { x: 0, z: 0 },
    b: { x: 1, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  const doc = checked({ ...emptyDoc(), walls: { w: wall }, openings: { o: { ...value, id: 'o', wallId: 'w', offset: 0.5 } } })
  if (!doc) return null
  const { width, height, sill, fill, style, panes, flip, frame, leaf, depth, glass, glazing, unit } = doc.openings.o
  const opening = {
    width,
    height,
    sill,
    fill,
    style,
    panes,
    flip,
    frame,
    leaf,
    ...(depth && { depth }),
    ...(glass && { glass }),
    ...(glazing && { glazing }),
    ...(unit && { unit }),
    ...outlineOf(doc.openings.o),
  }
  // A save only checks that sizes are numbers; the tool should not hold one no wall could take.
  return sizeProblem(opening, Number.MAX_VALUE) === null && height < MAX_PASTED_HEIGHT ? opening : null
}

const THROUGHS: readonly ShapeThrough[] = ['slab', 'ceiling']

function readClip(value: unknown): Clip | null {
  if (!isObject(value) || !isObject(value.wallTops) || !Array.isArray(value.levels)) return null
  const lists = {} as Record<(typeof KINDS)[number], Fields[]>
  for (const kind of KINDS) {
    const list = value[kind] ?? (NEWER_KINDS.includes(kind) ? [] : undefined)
    if (!Array.isArray(list) || !list.every((one) => isObject(one) && typeof one.id === 'string')) return null
    if (new Set(list.map((one: Fields) => one.id)).size !== list.length) return null
    lists[kind] = list
  }

  const levels = value.levels as Fields[]
  if (!levels.every(isObject)) return null
  const levelIds = new Set(levels.map((level) => level.id))
  // No prototype: an id such as "__proto__" must land as a key like any other.
  const wallTops: Record<Id, number> = Object.create(null) as Record<Id, number>
  // A tall wall may reach a level none of the group stands on: the check gets a stand-in for it.
  const reached: Id[] = []
  for (const wall of lists.walls) {
    const id = wall.id as Id
    if (wall.heightTo === undefined && wall.height === undefined) continue
    const top = value.wallTops[id]
    if (typeof top !== 'number' || !Number.isFinite(top)) return null
    wallTops[id] = top
    if (typeof wall.heightTo === 'string' && !levelIds.has(wall.heightTo) && !reached.includes(wall.heightTo)) reached.push(wall.heightTo)
  }

  const [ground] = emptyDoc().levels
  // Shapes on the clip's walls are checked as the save's shapes are, against those walls; an id in both lists is refused.
  const attachedIds = new Set(lists.attached.map((one) => one.id as Id))
  if (lists.shapes.some((one) => attachedIds.has(one.id as Id))) return null
  const keyed = Object.fromEntries(
    KINDS.filter((kind) => kind !== 'attached').map((kind) => [
      kind,
      Object.fromEntries((kind === 'shapes' ? [...lists.shapes, ...lists.attached] : lists[kind]).map((one) => [one.id, one])),
    ]),
  )
  // v50: read as a save, a shape copied without its floor or roof would let go of it; where it is put down decides that.
  const hosts = new Map(lists.shapes.map((one) => [one.id as Id, { on: one.host as ShapeHost | undefined, through: THROUGHS.find((way) => way === one.through) }]))
  const doc = checked({
    ...emptyDoc(),
    ...keyed,
    levels: [
      ...(levels[0]?.id === GROUND_LEVEL_ID ? [] : [ground]),
      ...levels,
      ...reached.filter((id) => id !== GROUND_LEVEL_ID).map((id) => ({ id, height: ground.height })),
    ],
    customColors: value.customColors,
  })
  if (!doc) return null
  for (const shape of Object.values(doc.shapes)) {
    const host = hosts.get(shape.id)
    if (!host?.on || shape.host || shape.kind !== 'prism' || shape.attach) continue
    shape.host = { kind: host.on.kind, id: host.on.id }
    if (host.through && shape.mode === 'cut') shape.through = host.through
  }

  const clip: Clip = {
    levels: doc.levels.filter((level) => levelIds.has(level.id)),
    walls: Object.values(doc.walls),
    openings: Object.values(doc.openings),
    floors: Object.values(doc.floors),
    roofs: Object.values(doc.roofs),
    columns: Object.values(doc.columns),
    railings: Object.values(doc.railings),
    stairs: Object.values(doc.stairs),
    voids: Object.values(doc.voids),
    rooms: Object.values(doc.rooms),
    shapes: Object.values(doc.shapes).filter((shape) => !attachedIds.has(shape.id)),
    furniture: Object.values(doc.furniture),
    wallTops,
    customColors: doc.customColors,
  }
  const standing = [clip.walls, clip.floors, clip.roofs, clip.columns, clip.railings ?? [], clip.stairs, clip.voids, clip.rooms, clipShapes(clip), clip.furniture ?? []].flat()
  if (standing.length === 0 || !standing.every((one) => levelIds.has(one.levelId))) return null
  // A shape listed as on a wall must still be on one of the clip's walls once read (the save drops a missing wall's attach).
  const attached = Object.values(doc.shapes).filter((shape) => attachedIds.has(shape.id))
  if (!attached.every(isAttached)) return null
  if (attached.length) clip.attached = attached
  // Read as a save's repeats are: a member the clip lacks is left out, a repeat left with none is dropped (SPEC v12 rule 4).
  const repeats = Object.values(doc.repeats)
  if (repeats.length) clip.repeats = repeats
  // v48 (SPEC v48 rule 9): read as a save's are: one whose source or parts the clip lacks lets go of them.
  const followers = Object.values(doc.followers ?? {})
  if (followers.length) clip.followers = followers
  const counts = isObject(value.plantsLike) ? value.plantsLike : {}
  const like = (clip.furniture ?? []).map((f) => [f.id, Object.hasOwn(counts, f.id) ? counts[f.id] : undefined] as const).filter((one): one is readonly [Id, number] => Number.isInteger(one[1]))
  if (like.length) clip.plantsLike = Object.fromEntries(like)
  const picked = Array.isArray(value.attachedSelected) ? value.attachedSelected.filter((id): id is Id => typeof id === 'string' && attachedIds.has(id)) : []
  if (picked.length) clip.attachedSelected = picked
  const hosted = Array.isArray(value.hosted) ? value.hosted.filter((id): id is Id => typeof id === 'string' && hosts.has(id)) : []
  if (hosted.length) clip.hosted = hosted
  return clip
}

/** What the clipboard text holds, checked as a save is; null for anything else. */
export function parseClip(text: string): Parsed | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(value) || value.houseBuilderClip !== 1) return null
  if (value.opening !== undefined) {
    const opening = readOpening(value.opening)
    return opening && { opening }
  }
  const clip = readClip(value.clip)
  return clip && { clip }
}

/** The clip's lowest level lands on `activeId`, the next on the one above, and so on. */
export function levelMap(doc: HouseDoc, activeId: Id, clip: Clip): { levels: Record<Id, Id> } | { missing: number } {
  const from = Math.max(0, levelIndex(doc, activeId))
  const missing = from + clip.levels.length - doc.levels.length
  if (missing > 0) return { missing }
  return { levels: Object.fromEntries(clip.levels.map((level, i) => [level.id, doc.levels[from + i].id])) }
}

/**
 * insertClip maps each object's level but not the level a tall wall reaches: when the wall moves to
 * another level, so does its reach, or it keeps its height in metres.
 */
function reaching(clip: Clip, levels: Record<Id, Id>): Clip {
  const walls = clip.walls.map((wall) => {
    if (wall.heightTo === undefined || levels[wall.levelId] === wall.levelId) return wall
    const to = levels[wall.heightTo]
    if (to !== undefined) return { ...wall, heightTo: to }
    const moved: Wall = { ...wall, height: clip.wallTops[wall.id] }
    delete moved.heightTo
    return moved
  })
  return { ...clip, walls }
}

/** Starts placing the group on the active level, or says why it cannot be. */
function beginPlacing(clip: Clip, verb: string, leftOut: number, part?: Id): void {
  const mapped = levelMap(useHouse.getState().doc, useUI.getState().activeLevelId, clip)
  if ('missing' in mapped) {
    const more = mapped.missing === 1 ? '1 more storey' : `${mapped.missing} more storeys`
    useUI.getState().toast(`This house needs ${more} above this one to paste this`)
    return
  }
  // It takes the place of the tool in the hand: both would show at the pointer (SPEC v55 rule 21).
  useUI.getState().setTool('select')
  startPlacing({ clip: reaching(clip, mapped.levels), verb, levels: mapped.levels, leftOut, part })
}

/** A lone door or window goes to the opening tool, to be put on a wall (SPEC v8 Q24). */
function holdOpening({ width, height, sill, fill, style, panes, flip, depth, shape, rise, glass, glazing, unit, frame, leaf }: LoneOpening, part: Id | null = null): void {
  const ui = useUI.getState()
  // First, so that whoever hears of the tool finds whose it is.
  usePlacing.setState({ placing: null, opening: part })
  ui.setTool('opening')
  // Never the glass wall preset, which would stretch the window to the wall's top.
  ui.setOpeningPreset(fill === 'door' || fill === 'doubleDoor' ? fill : 'windowSmall')
  // v16: the outline is set as it is, a rectangle's shape and rise cleared (the patch is merged).
  ui.setOpeningSpec({ width, height, sill, fill, style, panes, shape, rise })
  // Depth, like flip, is read against the wall it lands on.
  useUI.setState({ openingFlip: flip, openingDepth: depth })
  // v25: the glazing is held only for glass, as the glass is (SPEC V9). v34: the pasted opening keeps its own unit,
  // Thin when it has none, whatever its fill; it is held for that fill only (SPEC v34 rule 9).
  holdGlass(fill === 'glass' && glass ? glass : null, fill === 'glass' && glazing ? glazing : null, unit ?? THIN, fill)
  // v57: and its own colours; what the next new one gets stays as it was.
  holdFinishes({ frame, leaf })
}

// Openings left out of a copy are not in the text, so the count is kept for pasting it back.
let lastCopy = { text: '', leftOut: 0 }
export const rememberCopy = (copy: { text: string; leftOut: number }) => void (lastCopy = copy)

export function pasteText(text: string): void {
  const parsed = parseClip(text)
  if (!parsed) return useUI.getState().toast(NOTHING)
  if ('opening' in parsed) return holdOpening(parsed.opening)
  beginPlacing(parsed.clip, 'Paste', text === lastCopy.text ? lastCopy.leftOut : 0)
}

/** v57: a saved part, read before (repeat/parts), into the hand. */
export function holdPart(parsed: Parsed, part: Id): void {
  if ('opening' in parsed) holdOpening(parsed.opening, part)
  else beginPlacing(parsed.clip, 'Place part', 0, part)
}

/** Paste without the clipboard (SPEC v8 Q16). */
export function duplicate(): void {
  const copy = copyText(useHouse.getState().doc, useUI.getState().selected)
  if (!copy) return
  const parsed = parseClip(copy.text)
  if (!parsed) return
  if ('opening' in parsed) return holdOpening(parsed.opening)
  beginPlacing(parsed.clip, 'Duplicate', copy.leftOut)
}

/** Every object of every level; openings come along with their walls (SPEC v8 Q11). */
export function selectAll(): void {
  const { doc } = useHouse.getState()
  const of = (kind: 'wall' | 'floor' | 'void' | 'roof' | 'column' | 'railing' | 'stair' | 'shape' | 'furniture'): Selection[] =>
    Object.keys(recordsOf(doc, kind)).map((id) => ({ kind, id }))
  useUI.getState().setSelected([
    ...of('wall'),
    ...of('floor'),
    ...of('void'),
    ...of('roof'),
    ...of('column'),
    ...of('railing'),
    ...of('stair'),
    ...Object.values(doc.rooms).map(({ id, levelId, at }): Selection => ({ kind: 'room', id, levelId, at })),
    ...of('shape'),
    ...of('furniture'),
  ])
}

// Whoever started it (the keys or the group card), say what was left behind.
usePlacing.subscribe(({ placing }, previous) => {
  if (placing && placing.clip !== previous.placing?.clip && placing.leftOut > 0) useUI.getState().toast(leftOutMessage(placing.leftOut))
})

// Switching tool or level cancels placing.
useUI.subscribe((state, previous) => {
  if (state.tool !== previous.tool || state.activeLevelId !== previous.activeLevelId) cancelPlacing()
  if (state.tool !== 'opening' && previous.tool === 'opening') usePlacing.setState({ opening: null })
})
