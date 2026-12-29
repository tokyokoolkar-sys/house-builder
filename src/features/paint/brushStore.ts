// The brush: what it paints next, v57 (SPEC v57 rule 9): kept in this browser, and what the stroke being made has passed over.
import { create } from 'zustand'
import { NATURAL } from '../../core/finishes'
import { asInHouse, keep, keptText, keptValue } from '../../core/kept'
import type { CatalogTexture, ColorRef, TrimFinish } from '../../core/types'
import type { PaintLook } from '../bar/partPictures'
import { holdTextureScale, meanHex } from '../catalog/catalogRules'
import { catalogEntry } from '../catalog/catalogList'
import { hexTiled } from '../textures/hexRules'
import type { Brush, Target } from './brush'

interface BrushState extends Brush {
  /** the parts of the stroke in progress, in the order they were first passed */
  stroke: readonly Target[]
  /** v41: the part the stroke is passing that takes no texture (left out of it, but named by the pointer), else null */
  skipping: Target | null
}

type Naturals = Record<string, Record<string, ColorRef>>

export const BRUSH_KEY = 'house-builder:brush'
const FIRST: Brush = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly: false, texture: undefined }

/** A colour and a texture as a house file would be read that has them; undefined for what none could. */
function asRead(finish: unknown): TrimFinish | undefined {
  const read = asInHouse(
    (doc) => void (doc.columns.c = { id: 'c', levelId: doc.levels[0].id, at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 3, finish: finish as TrimFinish }),
    (doc) => doc.columns.c?.finish,
  )
  return JSON.stringify(read) === JSON.stringify(finish) ? read : undefined
}

/** What was kept of it: what says nothing sensible is as at first. */
export function readBrush(text: string | null): Brush {
  const { family, kind, color, colourOnly, texture } = (keptValue(text) ?? {}) as Partial<Brush>
  const known = Object.hasOwn(NATURAL, family ?? '') && Object.hasOwn(NATURAL[family!], kind ?? '')
  const { color: mean, ...worn } = keptValue(JSON.stringify(texture ?? null)) ?? {}
  const own = asRead({ kind: 'metal', color })
  const textured = asRead({ kind: 'metal', color: mean, texture: worn })
  return {
    ...FIRST,
    ...(known && { family, kind }),
    ...(own && { color: own.color }),
    colourOnly: colourOnly === true,
    ...(textured?.texture && { texture: { ...textured.texture, color: textured.color } }),
  }
}

export const useBrush = create<BrushState>()(() => ({ ...readBrush(keptText(BRUSH_KEY)), stroke: [], skipping: null }))
useBrush.subscribe(({ family, kind, color, colourOnly, texture }, last) => {
  if (family === last.family && kind === last.kind && color === last.color && colourOnly === last.colourOnly && texture === last.texture) return
  keep(BRUSH_KEY, { family, kind, color, colourOnly, texture })
})

/** Picks a kind; a colour that was the old kind's own follows to the new kind's own, as in the cards. */
export function setBrushKind(family: Brush['family'], kind: string): void {
  const { family: was, kind: old, color } = useBrush.getState()
  const natural = NATURAL as unknown as Naturals
  useBrush.setState({ family, kind, color: color === natural[was][old] ? natural[family][kind] : color })
}

/** A picture of its strip (SPEC v57 rule 8): from then on it paints that finish, whatever it had before. */
export function armBrush(look: PaintLook): void {
  const [family, kind] = look.split(':') as [Brush['family'], string]
  setBrushKind(family, kind)
  useBrush.setState({ colourOnly: false, texture: undefined })
}

// v41 (SPEC v41): the brush's own texture, set from the strip's head. None of these commits: the house changes only when
// a stroke paints.

/** Loads a texture picked in the panel at scale 1 and no turn, in the list's mean colour; the brush keeps its kind and colour. */
export function loadBrushTexture(id: string, mean: readonly [number, number, number]): void {
  useBrush.setState({ texture: { id, scale: 1, turn: 0, color: meanHex(mean) } })
}

/** The brush texture's scale, held within 0.1..10 at two decimals. */
export function setBrushTextureScale(scale: number): void {
  const { texture } = useBrush.getState()
  const held = holdTextureScale(scale)
  if (texture && held !== null) useBrush.setState({ texture: { ...texture, scale: held } })
}

/** A quarter turn more ("Turn 90°"), back to none after four. */
export function turnBrushTexture(): void {
  const { texture } = useBrush.getState()
  if (texture) useBrush.setState({ texture: { ...texture, turn: ((texture.turn + 1) % 4) as CatalogTexture['turn'] } })
}

/**
 * v47 (SPEC v47 rule 13): the brush texture's hex tiling as pressed; nothing when it already draws so (its stored value,
 * else its texture's default once the list is here).
 */
export function setBrushTextureHex(on: boolean): void {
  const { texture } = useBrush.getState()
  if (!texture) return
  const entry = catalogEntry(texture.id)
  if ((entry ? hexTiled(texture, entry) : texture.hex) === on) return
  useBrush.setState({ texture: { ...texture, hex: on } })
}

/** Takes the texture off the brush, which then paints its own kind and colour again. */
export const removeBrushTexture = (): void => useBrush.setState({ texture: undefined })
