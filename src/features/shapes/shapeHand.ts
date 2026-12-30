// v57 (SPEC v57 rules 8, 9 and 12): the shape in the hand: the picture taken last, whether it adds or cuts, and what each was given by hand
// last, its sizes and its finish, which the next of it takes. Kept in this browser.
import { SHAPE_MODES } from '../../core/constants'
import { asInHouse, changedOf, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import type { FreeShape, HouseDoc, Id, ShapeMode, Vec2 } from '../../core/types'
import { SHAPE_PICTURES, type ShapeLook } from '../bar/partPictures'
import { finishesThatFit, sameFinish } from '../catalog/catalogRules'
import { clampShapeSize, newShape } from './shapeRules'
import { useShapeTool, type ShapeSort, type ShapeToolKind, type UsedShape } from './shapeToolStore'
import { PRESET_MODES, type ShapePreset } from './wallSnap'

export const SHAPE_KEY = 'house-builder:shape'
type State = ReturnType<typeof useShapeTool.getState>

const KNIFE = { 'knife:rectangle': 'rectangle', 'knife:circle': 'circle', 'knife:corners': 'points' } as const
const isKnife = (look: ShapeLook): look is keyof typeof KNIFE => Object.hasOwn(KNIFE, look)
const isPreset = (look: ShapeLook): look is ShapePreset => Object.hasOwn(PRESET_MODES, look)

/** The picture that says what the tool has now. */
export function shapeLookOf({ kind, preset, draw }: Pick<State, 'kind' | 'preset' | 'draw'>): ShapeLook {
  if (preset) return preset
  return kind === 'knife' ? (`knife:${draw === 'points' ? 'corners' : draw}` as const) : kind
}

/** A picture under "New shape": the next one is that. */
export function pickShape(look: ShapeLook): void {
  if (isPreset(look)) useShapeTool.setState({ preset: look })
  else if (isKnife(look)) useShapeTool.setState({ kind: 'knife', preset: null, draw: KNIFE[look] })
  else useShapeTool.setState({ kind: look as ShapeToolKind, preset: null })
}

const AXES = ['x', 'y', 'z'] as const
const SORTS = SHAPE_PICTURES.flatMap(({ look }) => (isKnife(look) ? [] : [look as ShapeSort]))
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function readUsed(kept: unknown): UsedShape {
  if (!isRecord(kept)) return {}
  const { size } = kept
  const sizes = isRecord(size) ? AXES.flatMap((axis) => (typeof size[axis] === 'number' && Number.isFinite(size[axis]) ? [[axis, clampShapeSize(size[axis])]] : [])) : []
  const finish =
    kept.finish === undefined
      ? undefined
      : asInHouse(
          (doc) => void (doc.shapes.s = { ...newShape('s', doc.levels[0].id, 'box', 'solid', { x: 0, z: 0 }), finish: kept.finish as FreeShape['finish'] }),
          (doc) => doc.shapes.s?.finish,
        )
  return { ...(sizes.length > 0 ? { size: Object.fromEntries(sizes) } : {}), ...(finish ? { finish } : {}) }
}

export interface KeptShape {
  look: ShapeLook
  mode: ShapeMode
  used: State['used']
}

/** What was kept, each by itself: a size outside its limits is brought inside them, and what says nothing sensible is as at the very first. */
export function readShape(text: string | null): KeptShape {
  const kept = keptValue(text)
  const used = isRecord(kept?.used) ? kept.used : {}
  return {
    look: SHAPE_PICTURES.find(({ look }) => look === kept?.look)?.look ?? 'box',
    mode: SHAPE_MODES.find((mode) => mode === kept?.mode) ?? 'solid',
    used: Object.fromEntries(
      SORTS.flatMap((sort) => {
        const own = Object.hasOwn(used, sort) ? readUsed(used[sort]) : {}
        return Object.keys(own).length > 0 ? [[sort, own]] : []
      }),
    ),
  }
}

{
  const { look, mode, used } = readShape(keptText(SHAPE_KEY))
  pickShape(look)
  useShapeTool.setState({ mode, used })
}

useShapeTool.subscribe((now, was) => {
  if (now.mode === was.mode && now.used === was.used && shapeLookOf(now) === shapeLookOf(was)) return
  keep(SHAPE_KEY, { look: shapeLookOf(now), mode: now.mode, used: now.used } satisfies KeptShape)
})

/** What the next of this sort is given, a texture only where the house has room for it. */
export function usedOf(doc: HouseDoc, sort: ShapeSort): UsedShape {
  const { size, finish } = useShapeTool.getState().used[sort] ?? {}
  return { size, ...(finish ? { finish: structuredClone(finishesThatFit(doc, { finish }).finish) } : {}) }
}

/** Whether a new one was left without the texture the last had, for the house had no room for it. */
export const shapeCameWithout = (shape: FreeShape, sort: ShapeSort): boolean => useShapeTool.getState().used[sort]?.finish?.texture !== undefined && !shape.finish.texture

/** The solid or the cut a click on the ground places, as the last of its kind was made. */
export function shapeToPlace(doc: HouseDoc, id: Id, levelId: Id, kind: Exclude<ShapeToolKind, 'knife'>, mode: ShapeMode, at: Vec2): FreeShape {
  const { size, finish } = usedOf(doc, kind)
  const shape = newShape(id, levelId, kind, mode, at)
  return { ...shape, size: { ...shape.size, ...size }, finish: finish ?? shape.finish }
}

/** A niche or a shelf is not told from what a knife made once it stands: those this page has placed. */
const presetsMade = new Map<Id, ShapePreset>()
export const rememberPreset = (id: Id, preset: ShapePreset): void => void presetsMade.set(id, preset)

const sortOf = ({ id, kind }: FreeShape): ShapeSort | undefined => (kind === 'prism' ? presetsMade.get(id) : kind)

onHandChange((doc, last) => {
  const heard: Partial<Record<ShapeSort, UsedShape>> = {}
  let turned: ShapeMode | null = null
  for (const [shape, was] of changedOf(doc.shapes, last.shapes)) {
    const sort = sortOf(shape)
    if (!sort) continue
    const own: UsedShape = {}
    // How deep a box in a wall goes is the wall's to say.
    const axes = AXES.filter((axis) => shape.size[axis] !== was.size[axis] && !(axis === 'z' && shape.kind === 'box' && shape.attach))
    if (axes.length > 0) own.size = Object.fromEntries(axes.map((axis) => [axis, shape.size[axis]]))
    if (!sameFinish(shape.finish, was.finish)) own.finish = structuredClone(shape.finish)
    // Whether a niche or a shelf cuts is its picture's to say.
    if (shape.kind !== 'prism' && shape.mode !== was.mode) turned = shape.mode
    if (Object.keys(own).length > 0) heard[sort] = own
  }
  const { used } = useShapeTool.getState()
  const next = Object.fromEntries(Object.entries(heard).map(([sort, own]) => [sort, { ...used[sort as ShapeSort], ...own, ...(own.size ? { size: { ...used[sort as ShapeSort]?.size, ...own.size } } : {}) }]))
  if (Object.keys(next).length > 0) useShapeTool.setState({ used: { ...used, ...next } })
  if (turned) useShapeTool.setState({ mode: turned })
})
