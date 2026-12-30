// v57 (SPEC v57 rule 9): the piece in the hand, and what each piece and each picture of a plant was given by hand last, its sizes and its
// finish, which the next of it takes: a wardrobe made wider makes the next wardrobe wider and leaves the sofas alone. Kept in this browser.
// Garden plants with this tool too: which plant is in its hand is Garden's to keep (gardenHand).
import { asInHouse, changedOf, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import type { Furniture, FurnitureKind, HouseDoc, Id, Vec2 } from '../../core/types'
import { FURNITURE_PICTURES } from '../bar/partPictures'
import { finishesThatFit, sameFinish } from '../catalog/catalogRules'
import { shapedPlant, tidySize } from './furnitureEdit'
import { FURNITURE_KIND_IDS, isPlantKind, newFurniture, sizeEditable, sizeLimits, type FurnitureSize } from './furnitureKinds'
import { pickFurniture, useFurnitureTool, type UsedOf } from './furnitureToolStore'
import { plantForm, plantShapes } from './plantShapes'

export const FURNITURE_KEY = 'house-builder:furniture'

const SIZES: readonly FurnitureSize[] = ['width', 'depth', 'height']

/** What counts as another of the same: the piece, and of a plant its picture, which is a shape of it. */
const sortOf = (piece: Pick<Furniture, 'kind' | 'shape'>): string => (plantShapes(piece.kind).length > 0 ? `${piece.kind}:${plantForm(piece)}` : piece.kind)
const sortsOf = (kind: FurnitureKind): string[] => (plantShapes(kind).length > 0 ? plantShapes(kind).map((shape) => `${kind}:${shape}`) : [kind])
const SORTS = FURNITURE_KIND_IDS.flatMap((kind) => sortsOf(kind).map((sort) => ({ sort, kind })))

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function readUsed(kind: FurnitureKind, kept: unknown): UsedOf {
  if (!isRecord(kept)) return {}
  const used: UsedOf = {}
  for (const size of SIZES) {
    const value = kept[size]
    if (typeof value !== 'number' || !Number.isFinite(value) || !sizeEditable(kind, size)) continue
    const [min, max] = sizeLimits(kind, size)
    used[size] = tidySize(Math.min(max, Math.max(min, value)))
  }
  if (kept.finish !== undefined && !isPlantKind(kind)) {
    const finish = asInHouse(
      (doc) => void (doc.furniture.f = { ...newFurniture(kind, { x: 0, z: 0 }, doc.levels[0].id, 0, 'f'), finish: kept.finish as Furniture['finish'] }),
      (doc) => doc.furniture.f?.finish,
    )
    if (finish) used.finish = finish
  }
  return used
}

export interface KeptFurniture {
  /** the last picture; never a plant's */
  piece: FurnitureKind
  used: Readonly<Record<string, UsedOf>>
}

/** What was kept, each by itself: a size outside its limits is brought inside them, and what says nothing sensible is as in the catalogue. */
export function readFurniture(text: string | null): KeptFurniture {
  const kept = keptValue(text)
  const used = isRecord(kept?.used) ? kept.used : {}
  return {
    piece: FURNITURE_PICTURES.find(({ look }) => look === kept?.piece)?.look ?? FURNITURE_PICTURES[0].look,
    used: Object.fromEntries(
      SORTS.flatMap(({ sort, kind }) => {
        const own = Object.hasOwn(used, sort) ? readUsed(kind, used[sort]) : {}
        return Object.keys(own).length > 0 ? [[sort, own]] : []
      }),
    ),
  }
}

{
  const { piece, used } = readFurniture(keptText(FURNITURE_KEY))
  useFurnitureTool.setState({ picked: piece, piece, used })
}

useFurnitureTool.subscribe(({ piece, used }, last) => {
  if (piece !== last.piece || used !== last.used) keep(FURNITURE_KEY, { piece, used } satisfies KeptFurniture)
})

/** Furniture is about to be taken: with the last piece in the hand, for with a plant there it is Garden's. */
export function readyFurniture(): void {
  const { picked, piece } = useFurnitureTool.getState()
  if (!picked || isPlantKind(picked)) pickFurniture(piece)
}

/** The piece or the plant a click places, as the last of its sort was made. */
export function pieceToPlace(doc: HouseDoc, kind: FurnitureKind, at: Vec2, levelId: Id, rotationDeg: number, id: Id): Furniture {
  const { shapes, used } = useFurnitureTool.getState()
  const piece = shapedPlant(newFurniture(kind, at, levelId, rotationDeg, id), shapes[kind])
  const { finish, ...sizes } = used[sortOf(piece)] ?? {}
  return { ...piece, ...sizes, ...(finish ? { finish: structuredClone(finishesThatFit(doc, { finish }).finish) } : {}) }
}

/** Whether the next of this one's sort was to have a texture that the house has no room for. */
export const cameWithout = (piece: Furniture): boolean => useFurnitureTool.getState().used[sortOf(piece)]?.finish?.texture !== undefined && !piece.finish?.texture

onHandChange((doc, last) => {
  const heard: Record<string, UsedOf> = {}
  for (const [piece, was] of changedOf(doc.furniture, last.furniture)) {
    const own: UsedOf = {}
    // Another shape is a picture's to give, and the sizes that come with it.
    if (sortOf(piece) === sortOf(was)) for (const size of SIZES) if (piece[size] !== was[size]) own[size] = piece[size]
    if (piece.finish && !(was.finish && sameFinish(piece.finish, was.finish))) own.finish = structuredClone(piece.finish)
    if (Object.keys(own).length > 0) heard[sortOf(piece)] = { ...heard[sortOf(piece)], ...own }
  }
  const sorts = Object.keys(heard)
  if (sorts.length === 0) return
  useFurnitureTool.setState(({ used }) => ({ used: { ...used, ...Object.fromEntries(sorts.map((sort) => [sort, { ...used[sort], ...heard[sort] }])) } }))
})
