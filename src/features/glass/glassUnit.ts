// v34 (SPEC v34 rules 3, 4, 7): an opening's glass unit, as layers of glass and air, and how it fits its frame. Pure,
// so the drawing, the material and the card agree.
import type { GlassUnit } from '../../core/types'

type PresetKind = Exclude<GlassUnit['kind'], 'custom'>

/** Each preset's layers, millimetres, from one face to the other: glass, then air and glass in turn (rule 3). */
const PRESET_LAYERS: Record<PresetKind, readonly number[]> = {
  thin: [10],
  single: [6],
  laminated: [10],
  double: [4, 16, 4],
  triple: [4, 16, 4, 16, 4],
  block: [80],
}

/** Thin as a value, for the card and a held window with no unit of its own */
export const THIN: GlassUnit = { kind: 'thin' }

/** the depth kept free between the drawn unit and its frame's depth, metres (rule 4) */
export const FRAME_SPARE = 0.01

/** Thin (rule 2): absent, or set to Thin, the one 1 cm pane every opening had before v34. */
export const isThin = (unit: GlassUnit | undefined): boolean => unit === undefined || unit.kind === 'thin'

/** The unit's layers, millimetres, glass first and last; Thin when absent. */
export const unitLayers = (unit: GlassUnit | undefined): readonly number[] =>
  unit === undefined ? PRESET_LAYERS.thin : unit.kind === 'custom' ? [unit.mm] : PRESET_LAYERS[unit.kind]

/** The unit's whole thickness, millimetres. */
export const unitMillimetres = (unit: GlassUnit | undefined): number => unitLayers(unit).reduce((sum, mm) => sum + mm, 0)

/** How many panes the unit draws: one for a slab, two for Double, three for Triple. */
export const paneCount = (unit: GlassUnit | undefined): number => (unitLayers(unit).length + 1) / 2

/** The thickest single pane, millimetres (rule 7: what the New glass's transmission thickness follows). */
export const thickestPane = (unit: GlassUnit | undefined): number => Math.max(...unitLayers(unit).filter((_, i) => i % 2 === 0))

/** A unit as one string: its kind, and a custom one's millimetres; absent is Thin. */
const unitKey = (unit: GlassUnit | undefined): string => {
  if (unit === undefined) return 'thin'
  return unit.kind === 'custom' ? `custom:${unit.mm}` : unit.kind
}

export const sameUnit = (a: GlassUnit | undefined, b: GlassUnit | undefined): boolean => unitKey(a) === unitKey(b)

/**
 * Each of `panes` stacked blended panes' opacity, so that together they cover what lies behind as one pane at `opacity`
 * does (SPEC v34 rule 7): 1 - (1 - opacity)^(1/n). One pane keeps the opacity as it is.
 */
export const paneOpacity = (opacity: number, panes: number): number => (panes === 1 ? opacity : 1 - (1 - opacity) ** (1 / panes))

/** One drawn layer: its centre from the unit's centre and its depth, metres, across the wall. */
export interface DrawnLayer {
  z: number
  depth: number
}

/** The unit as drawn in a frame: its panes and the air gaps between them, and its whole depth, metres. */
export interface DrawnUnit {
  panes: DrawnLayer[]
  gaps: DrawnLayer[]
  depth: number
  /** made thinner than its layers add up to, to fit the frame (rule 4) */
  shrunk: boolean
}

/**
 * The unit drawn in a frame `frameDepth` metres deep (rules 3, 4): centred on the frame's centre, at most FRAME_SPARE
 * less deep than it. A unit that must shrink keeps its panes and narrows its air gaps equally; a one-slab unit shrinks.
 */
export function drawnUnit(unit: GlassUnit | undefined, frameDepth: number): DrawnUnit {
  const layers = unitLayers(unit).map((mm) => mm / 1000)
  const full = layers.reduce((sum, m) => sum + m, 0)
  const most = frameDepth - FRAME_SPARE
  const shrunk = full > most + 1e-9
  let fitted = layers
  if (shrunk && layers.length === 1) fitted = [most]
  else if (shrunk) {
    const glass = layers.filter((_, i) => i % 2 === 0).reduce((sum, m) => sum + m, 0)
    const gap = Math.max(0, (most - glass) / ((layers.length - 1) / 2))
    fitted = layers.map((m, i) => (i % 2 === 0 ? m : gap))
  }
  const depth = fitted.reduce((sum, m) => sum + m, 0)
  const panes: DrawnLayer[] = []
  const gaps: DrawnLayer[] = []
  let from = -depth / 2
  fitted.forEach((m, i) => {
    // "+ 0" turns -0 into 0, so a lone slab stands exactly on the frame's centre.
    ;(i % 2 === 0 ? panes : gaps).push({ z: from + m / 2 + 0, depth: m })
    from += m
  })
  return { panes, gaps, depth, shrunk }
}

/** The card's line for the unit's layers (rule 8): "24 mm: 4 glass, 16 air, 4 glass". */
export const layersText = (unit: GlassUnit | undefined): string =>
  `${unitMillimetres(unit)} mm: ${unitLayers(unit)
    .map((mm, i) => `${mm} ${i % 2 === 0 ? 'glass' : 'air'}`)
    .join(', ')}`

/** The card's line when the unit is drawn thinner than it is (rule 4), or null when it fits. */
export function fitText(unit: GlassUnit | undefined, frameDepth: number): string | null {
  const drawn = drawnUnit(unit, frameDepth)
  return drawn.shrunk ? `Drawn ${Math.round(drawn.depth * 1000)} mm to fit the frame` : null
}
