// v57 (SPEC v57 rules 40 to 42 and 44): a glass door drawn as a sliding door, its panels framed on two tracks, a thin steel rail in the
// floor for each track, and a steel bar to pull each moving panel by. Pure. Whether an opening is one is never decided here: it is handed
// down as `slides`, and drawnParts gives the opening's own parts whenever it is not.
import { openingShape } from '../../core/openingShape'
import type { GlassUnit, OpeningSpec } from '../../core/types'
import { unitPlaceKey } from '../../scene/gi/glass/unitData'
import { drawnUnit } from '../glass/glassUnit'
import type { CornerCut } from './corner'
import { barMesh } from './handles'
import { barDepthFor, DEFAULT_SITE, FRAME_WIDTH, MULLION_HEIGHT, openingParts, paneUnit, SPACER_WIDTH, STEEL_BAR_WIDTH, STEEL_FRAME_WIDTH, type OpeningPart, type OpeningSite, type Vec3Tuple } from './openingModel'
import { panesShown } from './panesShown'

/** the sill, a flat one, and the rails that stand on it: both clear of the drawn floors that come in under the door (FLOOR_Y) */
const SILL_HEIGHT = 0.024
const RAIL_HEIGHT = 0.006
const RAIL_DEPTH = 0.006
/** a panel's uprights start this far above the floor */
const FOOT = 0.026
/** the gap between two panels on one track, metres */
const SAME_TRACK_GAP = 0.003
/** the two tracks lie this far apart, between the panels' faces */
const TRACK_APART = 0.006
/** a panel's frame: 8 cm wide at most, and 18% of its own width on a narrow one */
const STILE_MAX = 0.08
const STILE_SHARE = 0.18
const PANEL_DEPTH_MAX = 0.045
/** a panel's upright narrower than this has no room for a bar to pull by, which is 1.6 cm thick */
const PULL_STILE_MIN = 0.02
/** a pull bar stands this high above the floor, and reaches this far above its middle */
const PULL_HEIGHT = 1
const PULL_TOP = 0.168

/** One panel: its place across the opening, whether it moves, and the side its bar is pulled by (0 for none). */
export interface Panel {
  x0: number
  x1: number
  moves: boolean
  pull: -1 | 0 | 1
}

/** How deep a panel is in a frame this deep: two of them stand one behind the other. Its glass unit is drawn to fit it. */
export const panelDepth = (frameDepth: number): number => Math.min(PANEL_DEPTH_MAX, (frameDepth - 0.01) / 2)

/** Whether the panel `i` of `count` moves: one moves; two, the one on the side of `hand`; an odd number, the two at the ends; an even one, the two in the middle. */
function movesAt(i: number, count: number, hand: 1 | -1): boolean {
  if (count === 1) return true
  if (count === 2) return i === (hand === 1 ? 1 : 0)
  if (count % 2 === 1) return i === 0 || i === count - 1
  return i === count / 2 - 1 || i === count / 2
}

/** The side a moving panel's bar is pulled by: its jamb side for one or two, the outside ends for an odd number, the meeting edge in the middle for an even one. */
function pullAt(i: number, count: number, hand: 1 | -1): -1 | 0 | 1 {
  if (!movesAt(i, count, hand)) return 0
  if (count <= 2) return hand
  if (count % 2 === 1) return i === 0 ? -1 : 1
  return i === count / 2 - 1 ? 1 : -1
}

/**
 * The panels of `count` across the span from `from` to `to`, left to right, all of one width. Neighbours one of which moves and one of
 * which does not overlap by a stile; neighbours on one track stand 3 mm apart. The first begins at `from`, the last ends at `to`.
 */
export function panelsOf(count: number, from: number, to: number, hand: 1 | -1): { stile: number; panels: Panel[] } {
  if (count < 1) return { stile: 0, panels: [] }
  const width = to - from
  const moves = Array.from({ length: count }, (_, i) => movesAt(i, count, hand))
  const stile = Math.min(STILE_MAX, (STILE_SHARE * width) / count)
  // What lies between one panel and the next: a stile's overlap is negative, a gap on one track positive.
  const between = moves.slice(1).map((moving, i) => (moving !== moves[i] ? -stile : SAME_TRACK_GAP))
  const each = (width - between.reduce((sum, step) => sum + step, 0)) / count
  let x0 = from
  const panels = moves.map((moving, i): Panel => {
    const panel = { x0, x1: x0 + each, moves: moving, pull: pullAt(i, count, hand) }
    x0 += each + (between[i] ?? 0)
    return panel
  })
  return { stile, panels }
}

/**
 * What an opening is made of: a sliding door's panels where `slides`, else openingParts as it is. Left out, the opening's own parts
 * stay as they were, and so do parts for corners and for shapes that are not rectangles.
 */
export function drawnParts(spec: OpeningSpec, flip: boolean, slides: boolean, site: OpeningSite = DEFAULT_SITE, corners: readonly CornerCut[] = [], unit?: GlassUnit): OpeningPart[] {
  if (!slides || corners.length || openingShape(spec) !== 'rect') return openingParts(spec, flip, site, corners, unit)
  return slidingParts(spec, flip, site, unit)
}

function slidingParts(spec: OpeningSpec, flip: boolean, site: OpeningSite, unit?: GlassUnit): OpeningPart[] {
  const { width: w, height: h, style } = spec
  const panes = panesShown(spec)
  const count = panes.across
  const modern = style === 'modern'
  const f = modern ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const depth = site.frameDepth
  const across = site.frameZ
  const face = flip ? 1 : -1
  const hand: 1 | -1 = flip ? -1 : 1
  const d = panelDepth(depth)
  const kind = unit?.kind ?? 'thin'
  const parts: OpeningPart[] = []
  const frame = (size: Vec3Tuple, position: Vec3Tuple) => parts.push({ material: 'frame', size, position, castShadow: true })
  const steel = (size: Vec3Tuple, position: Vec3Tuple) => parts.push({ material: 'steel', size, position, castShadow: true })

  // The jambs and the head, as a window has them, and the sill on the floor.
  frame([f, h, depth], [-(w / 2 - f / 2), 0, across])
  frame([f, h, depth], [w / 2 - f / 2, 0, across])
  frame([w - 2 * f, f, depth], [0, h / 2 - f / 2, across])
  frame([w - 2 * f, SILL_HEIGHT, depth], [0, -h / 2 + SILL_HEIGHT / 2, across])

  // A panel on the moving track lies on the face the door hangs on, the other one on the still track; one panel is on the wall's line.
  const trackAt = (moves: boolean) => (count === 1 ? across : across + ((moves ? face : -face) * (d + TRACK_APART)) / 2)
  for (const z of count === 1 ? [across] : [trackAt(true), trackAt(false)]) steel([w - 2 * f, RAIL_HEIGHT, RAIL_DEPTH], [0, -h / 2 + SILL_HEIGHT + RAIL_HEIGHT / 2, z])

  const { stile, panels } = panelsOf(count, -w / 2 + f, w / 2 - f, hand)
  const bottom = -h / 2 + FOOT
  const top = h / 2 - f
  panels.forEach(({ x0, x1, moves, pull }, i) => {
    const z = trackAt(moves)
    const width = x1 - x0
    const midX = (x0 + x1) / 2
    // Each panel's own frame: uprights at its sides, and a rail at its top and bottom between them.
    frame([stile, top - bottom, d], [x0 + stile / 2, (top + bottom) / 2, z])
    frame([stile, top - bottom, d], [x1 - stile / 2, (top + bottom) / 2, z])
    frame([width - 2 * stile, stile, d], [midX, top - stile / 2, z])
    frame([width - 2 * stile, stile, d], [midX, bottom + stile / 2, z])
    // Inside it, as a window has them: the glass unit's panes and spacers, and the bars across.
    const [gx0, gx1, gy0, gy1] = [x0 + stile, x1 - stile, bottom + stile, top - stile]
    const [iw, ih, cx, cy] = [gx1 - gx0, gy1 - gy0, (gx0 + gx1) / 2, (gy0 + gy1) / 2]
    const drawn = drawnUnit(unit, d)
    for (const pane of drawn.panes)
      parts.push({ material: 'glass', size: [iw, ih, pane.depth], position: [cx, cy, z + pane.z], castShadow: false, unit: paneUnit(kind, drawn, z, pane, `${unitPlaceKey(z)}:${i}`) })
    for (const gap of drawn.gaps) parts.push({ material: 'spacer', size: [iw, ih, gap.depth], position: [cx, cy, z + gap.z], castShadow: false, ring: SPACER_WIDTH })
    for (let k = 1; k < panes.down; k++) {
      frame([iw, modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT, Math.min(barDepthFor(drawn), d)], [cx, gy0 + (ih * k) / panes.down, z])
    }
    // A moving panel's bar: on both of its faces, its middle a metre up, on the upright its pull says.
    const y = -h / 2 + PULL_HEIGHT
    if (!moves || pull === 0 || y + PULL_TOP > top || stile < PULL_STILE_MIN) return
    const x = pull === -1 ? x0 + stile / 2 : x1 - stile / 2
    for (const side of [1, -1] as const) {
      const mesh = barMesh(side)
      parts.push({ material: 'steel', size: mesh.size, position: [x, y, z + (side * d) / 2], castShadow: true, mesh, side })
    }
  })
  // What is cut lower than it is drawn leaves out the parts that have no size.
  return parts.filter(({ size }) => size.every((v) => v > 0))
}
