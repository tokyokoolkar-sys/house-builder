// Finishes: what a surface is made of and its colour. Every renderer reads colours through
// resolveColor, and every default finish comes from here, so old saves and new objects agree.
import { CUSTOM_COLORS_MAX, PALETTE_COLORS, PALETTE_HEX } from './constants'
import type {
  ColorRef,
  Finish,
  FloorFinish,
  FloorFinishKind,
  PaletteColor,
  RoofFinish,
  RoofFinishKind,
  StairFinish,
  StairFinishKind,
  TrimFinish,
  TrimFinishKind,
  WallFinish,
  WallFinishKind,
  WindowStyle,
} from './types'

const HEX = /^#[0-9a-f]{6}$/

export const isPaletteColor = (value: unknown): value is PaletteColor => PALETTE_COLORS.includes(value as PaletteColor)

/** A palette name, or '#rrggbb' in lower case. */
export const isColorRef = (value: unknown): value is ColorRef =>
  isPaletteColor(value) || (typeof value === 'string' && HEX.test(value))

/** The colour as '#rrggbb'. */
export const resolveColor = (color: ColorRef): string => (isPaletteColor(color) ? PALETTE_HEX[color] : color)

/** The families of finishes; each has its own kinds (NATURAL lists them with their own colours). */
export type FinishFamily = 'wall' | 'floor' | 'roof' | 'trim' | 'stair'

/**
 * Each kind's own colour: what it looks like untinted (oak is brown, brick is red). Switching kind
 * keeps a colour the user chose, but a colour that was the old kind's own becomes the new kind's.
 */
export const NATURAL: {
  wall: Record<WallFinishKind, ColorRef>
  floor: Record<FloorFinishKind, ColorRef>
  roof: Record<RoofFinishKind, ColorRef>
  trim: Record<TrimFinishKind, ColorRef>
  stair: Record<StairFinishKind, ColorRef>
} = {
  wall: {
    plaster: 'chalk',
    brick: '#a85d42',
    wood: '#b98a5e',
    stone: 'stone',
    concrete: '#b5b0a6',
  },
  // The middles of v1–v5's floor textures.
  floor: {
    oak: '#be9060',
    tile: '#e8dcc6',
    stone: '#b7a68c',
    concrete: '#c8bfae',
    carpet: '#a99f91',
    herringbone: '#be9060',
    // v19: the ground finishes; each has a pattern of its own (finishes/patterns) but water, whose pool shows its surface
    lawn: '#6e9a4b',
    gravel: '#cfccc4',
    paving: '#a89a88',
    deck: '#a97c52',
    water: '#4f8fbf',
    // v24d: a glass floor is drawn clear, in one material (features/floors/materials); this is its swatch
    glass: '#cfe6e2',
  },
  roof: {
    shingle: '#9c5b3e',
    metal: 'slate',
    clayTile: 'terracotta',
    membrane: '#b9ab97',
  },
  trim: { painted: '#f6f1e7', wood: '#b98a5e', metal: '#1f2226' },
  stair: { wood: '#be9060', concrete: '#c8bfae', metal: '#6e757d' },
}

/** `finish` with another kind; its colour follows the kind only if it was the old kind's own. */
export function withKind<K extends string>(finish: Finish<K>, kind: K, natural: Record<K, ColorRef>): Finish<K> {
  return {
    ...finish,
    kind,
    color: finish.color === natural[finish.kind] ? natural[kind] : finish.color,
  }
}

/** The finishes v1–v5 objects were drawn with, so old saves and new objects look as they did. */
export const DEFAULT_FINISH = {
  /** also a room's ceiling and a slab's edge */
  wall: (color: ColorRef = 'chalk'): WallFinish => ({ kind: 'plaster', color }),
  floor: (kind: FloorFinishKind = 'oak'): FloorFinish => ({
    kind,
    color: NATURAL.floor[kind],
  }),
  slopes: (flat: boolean): RoofFinish =>
    flat ? { kind: 'membrane', color: '#b9ab97' } : { kind: 'shingle', color: '#9c5b3e' },
  /** a flat roof's edge was a shade darker than its top */
  ends: (flat: boolean): WallFinish => ({
    kind: 'plaster',
    color: flat ? '#a0927f' : 'chalk',
  }),
  /** classic frames are cream wood-look paint; modern ones thin black steel */
  frame: (style: WindowStyle): TrimFinish =>
    style === 'modern' ? { kind: 'metal', color: '#1f2226' } : { kind: 'painted', color: '#f6f1e7' },
  leaf: (): TrimFinish => ({ kind: 'wood', color: '#b98a5e' }),
  /** columns and railings were steel */
  steel: (): TrimFinish => ({ kind: 'metal', color: '#6e757d' }),
  stair: (): StairFinish => ({ kind: 'wood', color: '#be9060' }),
}

/** The custom colours with `color` added first (once), at most CUSTOM_COLORS_MAX; palette names are not kept. */
export function rememberCustom(customColors: readonly string[], color: ColorRef): string[] {
  if (isPaletteColor(color)) return [...customColors]
  return [color, ...customColors.filter((c) => c !== color)].slice(0, CUSTOM_COLORS_MAX)
}
