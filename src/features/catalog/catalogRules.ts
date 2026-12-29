// v40 Poly Haven texture catalog (SPEC v40): the rules that need no renderer — what an id may be, which ids a house
// uses and which of them are drawn (the cap), a texture's real size, its mean as a colour, and comparing finishes.
import type { CatalogTexture, ColorRef, Finish, HouseDoc } from '../../core/types'
import { isPublished } from '../../core/untouched'

/** at most this many different textures in a house (rule 4; DECISIONS "v40 trial": 16 measured 218–231 MB) */
export const CATALOG_CAP = 16
export const TEXTURE_SCALE_MIN = 0.1
export const TEXTURE_SCALE_MAX = 10

/**
 * The most pixels a decoded colour or normal map keeps, and a roughness map (SPEC v40 rule 6): a square 1k set with
 * mipmaps is then 12 MiB of GPU memory, so 16 stay under 256 MiB whatever their shape (a 1k map of a 1 × 2 m texture is
 * 1024 × 2048).
 */
export const MAP_PIXELS = 1024 * 1024
export const ROUGH_PIXELS = 512 * 512

/** A map's decoded size: as it is within `maxPixels`, else shrunk to it with its shape kept; at least 1 px a side. */
export function mapSize(width: number, height: number, maxPixels: number): [number, number] {
  if (width * height <= maxPixels) return [width, height]
  const shrink = Math.sqrt(maxPixels / (width * height))
  const w = Math.max(1, Math.floor(width * shrink))
  const h = Math.max(1, Math.floor(height * shrink))
  if (w * h <= maxPixels) return [w, h]
  // A side held at 1 px leaves the other the whole budget.
  return w === 1 ? [1, Math.floor(maxPixels)] : [Math.floor(maxPixels), 1]
}
const ID_MAX = 80
/** a Poly Haven slug (lower-case words joined by `_`), with an optional `:<version>` for a colour version */
const ID = /^[a-z0-9]+(?:_[a-z0-9]+)*(?::[a-z0-9]+(?:_[a-z0-9]+)*)?$/

/** Whether a value can be a catalog id: the only part of a texture a save gives (rule 6: URLs come from the list). */
export const isCatalogId = (value: unknown): value is string => typeof value === 'string' && value.length <= ID_MAX && ID.test(value)

const isFinishWithTexture = (value: unknown): value is Finish<string> & { texture: CatalogTexture } => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as { kind?: unknown; color?: unknown; texture?: { id?: unknown } }
  return typeof v.kind === 'string' && typeof v.color === 'string' && typeof v.texture?.id === 'string'
}

/** v55 (SPEC v55 rule 15): the second colour that a stair, a railing or an opening without a style only carries: nothing wears it. */
function unworn(part: object): readonly unknown[] {
  const { picked, style, frame, rail, railingPicked, railingStyle, railingRail } = part as Record<string, unknown>
  if (picked && !style) return [frame, rail]
  return railingPicked && !railingStyle ? [railingRail] : []
}

/** Every texture id the house's finishes carry, on every level, once each, in id order. */
export function textureIds(doc: HouseDoc): string[] {
  const ids = new Set<string>()
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    if (isFinishWithTexture(value)) ids.add(value.texture.id)
    const left = unworn(value)
    for (const child of Array.isArray(value) ? value : Object.values(value)) if (!left.includes(child)) walk(child)
  }
  walk(doc)
  return [...ids].sort()
}

/** The ids drawn: the first CATALOG_CAP in id order (rule 4); the rest draw their kind. */
export function drawnTextureIds(ids: readonly string[]): ReadonlySet<string> {
  return new Set([...new Set(ids)].sort().slice(0, CATALOG_CAP))
}

/** What a pick beyond the cap says (rule 4). */
export const CAP_TOAST = `This house uses ${CATALOG_CAP} Poly Haven textures, the most it can hold. Remove one to add another.`

/**
 * Whether a pick of this id may be committed (rule 4): always for an id the house uses (`before`), else only if the house
 * as the pick leaves it (`after`) holds at most CATALOG_CAP ids, so a part may swap its only use of one id for another.
 */
export function mayPick(before: HouseDoc, after: HouseDoc, id: string): boolean {
  return textureIds(before).includes(id) || textureIds(after).length <= CATALOG_CAP
}

/** which textures a published house uses: nothing changes in one, and the column in the hand asks at every move */
const usedIn = new WeakMap<HouseDoc, ReadonlySet<string>>()
function idsIn(doc: HouseDoc): ReadonlySet<string> {
  const known = usedIn.get(doc)
  if (known) return known
  const ids = new Set(textureIds(doc))
  if (isPublished(doc)) usedIn.set(doc, ids)
  return ids
}

/**
 * v57 (SPEC v57 rule 9): the finishes the next column, door or window takes after what was used last, by mayPick's rule: one
 * whose texture the house has no room for comes without it. Several share the room there is.
 */
export function finishesThatFit<T extends object>(doc: HouseDoc, finishes: T): T {
  const wanted = Object.entries(finishes) as [string, Finish<string>][]
  if (!wanted.some(([, { texture }]) => texture)) return finishes
  const ids = new Set(idsIn(doc))
  const comes = (id: string) => ids.has(id) || (ids.size < CATALOG_CAP && ids.add(id))
  return Object.fromEntries(wanted.map(([key, finish]) => [key, !finish.texture || comes(finish.texture.id) ? finish : untextured(finish)])) as T
}

/** A texture's scale held within 0.1..10 at two decimals (the card's and the brush's Scale), or null for no number. */
export function holdTextureScale(scale: number): number | null {
  if (!Number.isFinite(scale)) return null
  return Math.round(Math.min(TEXTURE_SCALE_MAX, Math.max(TEXTURE_SCALE_MIN, scale)) * 100) / 100
}

/** UV repeats for one copy covering size × scale metres, where one UV unit covers `unit` metres. */
export function textureRepeat(size: readonly [number, number], scale: number, unit: number): [number, number] {
  return [unit / (size[0] * scale), unit / (size[1] * scale)]
}

/** The finish without its texture: what a part that draws no texture (a screen, a pattern, an unset stand-in) keeps. */
export function untextured<F extends { texture?: CatalogTexture }>(finish: F): F {
  if (!finish.texture) return finish
  const copy = { ...finish }
  delete copy.texture
  return copy
}

/** A linear mean colour as sRGB `#rrggbb`, each channel clamped to 0..1 (NaN as 0). */
export function meanHex(mean: readonly [number, number, number]): ColorRef {
  const channel = (linear: number) => {
    const v = Number.isFinite(linear) ? Math.min(1, Math.max(0, linear)) : 0
    const srgb = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
    return Math.round(srgb * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${mean.map(channel).join('')}`
}

/** Two textures the same (both absent counts as the same). v47: hex tiling as stored too (absent follows the default). */
export function sameTexture(a: CatalogTexture | undefined, b: CatalogTexture | undefined): boolean {
  if (!a || !b) return a === b
  return a.id === b.id && a.scale === b.scale && a.turn === b.turn && a.hex === b.hex
}

/** Two finishes the same: kind, colour and texture (rule 2: code that compares finishes compares the texture too). */
export function sameFinish(a: Finish<string>, b: Finish<string>): boolean {
  return a.kind === b.kind && a.color === b.color && sameTexture(a.texture, b.texture)
}
