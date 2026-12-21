// The brush: what it paints next, and what the stroke being made has passed over.
import { create } from 'zustand'
import { NATURAL } from '../../core/finishes'
import type { CatalogTexture, ColorRef } from '../../core/types'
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

export const useBrush = create<BrushState>()(() => ({
  family: 'wall',
  kind: 'plaster',
  color: 'sage',
  colourOnly: false,
  texture: undefined,
  stroke: [],
  skipping: null,
}))

type Naturals = Record<string, Record<string, ColorRef>>

/** Picks a kind; a colour that was the old kind's own follows to the new kind's own, as in the cards. */
export function setBrushKind(family: Brush['family'], kind: string): void {
  const { family: was, kind: old, color } = useBrush.getState()
  const natural = NATURAL as unknown as Naturals
  useBrush.setState({ family, kind, color: color === natural[was][old] ? natural[family][kind] : color })
}

// v41 (SPEC v41): the brush's own texture, set from the Paint card. None of these commits: the house changes only when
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
