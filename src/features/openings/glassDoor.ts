// v57 (SPEC v57 rules 51 to 53): a glass door that swings, one leaf or two that meet in the middle, each a frame of its own round its
// glass. Pure. It hangs as a door of wood does (openingModel.ts); whether an opening is one is handed down (Slides).
import { leavesOf } from '../../core/openingShape'
import type { GlassUnit, OpeningSpec } from '../../core/types'
import { unitPlaceKey } from '../../scene/gi/glass/unitData'
import { drawnUnit } from '../glass/glassUnit'
import { barMesh, PULL_HEIGHT, PULL_TOP } from './handles'
import {
  barDepthFor,
  FRAME_WIDTH,
  handleHeight,
  LEAF_GAP,
  LEAF_THICKNESS,
  leverSize,
  leversOf,
  MULLION_HEIGHT,
  paneUnit,
  SPACER_WIDTH,
  STEEL_BAR_WIDTH,
  STEEL_FRAME_WIDTH,
  type OpeningPart,
  type OpeningSite,
  type Vec3Tuple,
} from './openingModel'
import { panesShown } from './panesShown'

/** a leaf's uprights and its top rail: this wide, and less on a narrow leaf, as a share of its width */
const STILE = 0.1
const STILE_SHARE = 0.18
/** its bottom rail, and less on a low leaf, as a share of its height: that it is deeper than the others is what tells it from a sliding panel */
const FOOT = 0.2
const FOOT_SHARE = 0.12
/** with the thin frame all four */
const THIN = 0.04
/** the strip over the gap where two leaves meet: clear of the levers' plates, and of the bars on the thin frame */
const STRIP = { classic: 0.03, thin: 0.02, deep: 0.006 }
/** how far in from the other face the gap is closed: deeper, the leaf's lit edge stands beside the dark line as a light one */
const GAP_IN = 0.002

/** A leaf's own frame, metres. */
export function leafFrame(leafWidth: number, leafHeight: number, thin: boolean): { stile: number; foot: number } {
  if (thin) return { stile: THIN, foot: THIN }
  return { stile: Math.min(STILE, STILE_SHARE * leafWidth), foot: Math.min(FOOT, FOOT_SHARE * leafHeight) }
}

/** What of the opening one leaf is: its panes are as many as fit in that. */
export const leafOf = <Sized extends { width: number }>(spec: Sized): Sized => ({ ...spec, width: spec.width / leavesOf(spec.width) })

export function swingingParts(spec: OpeningSpec, flip: boolean, site: OpeningSite, unit?: GlassUnit): OpeningPart[] {
  const { width: w, height: h, style } = spec
  const thin = style === 'modern'
  const f = thin ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const face = flip ? 1 : -1
  const z = flip ? site.leafZ.right : site.leafZ.left
  const kind = unit?.kind ?? 'thin'
  const drawn = drawnUnit(unit, LEAF_THICKNESS)
  const parts: OpeningPart[] = []
  const frame = (size: Vec3Tuple, position: Vec3Tuple, more: Partial<OpeningPart> = {}) => parts.push({ material: 'frame', size, position, castShadow: true, ...more })

  // The jambs and the head, and no sill, as a door has them.
  frame([f, h, site.frameDepth], [-(w / 2 - f / 2), 0, site.frameZ])
  frame([f, h, site.frameDepth], [w / 2 - f / 2, 0, site.frameZ])
  frame([w - 2 * f, f, site.frameDepth], [0, h / 2 - f / 2, site.frameZ])

  const count = leavesOf(w)
  const leafWidth = (w - 2 * f - (count + 1) * LEAF_GAP) / count
  const [bottom, top] = [-h / 2 + LEAF_GAP, h / 2 - f]
  const middle = (bottom + top) / 2
  const { stile, foot } = leafFrame(leafWidth, top - bottom, thin)
  const panes = panesShown(leafOf(spec))
  const bar = thin ? STEEL_BAR_WIDTH : MULLION_HEIGHT
  const barDepth = Math.min(barDepthFor(drawn), LEAF_THICKNESS)

  // The way to its hinges from a leaf's middle: of two each to its own jamb, of one as a door's, which turns with the face it hangs on.
  const leaves: readonly { x: number; hinges: 1 | -1 }[] = count === 1 ? [{ x: 0, hinges: face }] : ([-1, 1] as const).map((side) => ({ x: (side * (leafWidth + LEAF_GAP)) / 2, hinges: side }))
  leaves.forEach(({ x, hinges }, i) => {
    const [x0, x1] = [x - leafWidth / 2, x + leafWidth / 2]
    // The uprights go from top to bottom, and the rails between them.
    frame([stile, top - bottom, LEAF_THICKNESS], [x0 + stile / 2, middle, z])
    frame([stile, top - bottom, LEAF_THICKNESS], [x1 - stile / 2, middle, z])
    const [gx0, gx1, gy0, gy1] = [x0 + stile, x1 - stile, bottom + foot, top - stile]
    const [iw, ih, cy] = [gx1 - gx0, gy1 - gy0, (gy0 + gy1) / 2]
    frame([iw, stile, LEAF_THICKNESS], [x, top - stile / 2, z])
    frame([iw, foot, LEAF_THICKNESS], [x, bottom + foot / 2, z])
    for (const pane of drawn.panes)
      parts.push({ material: 'glass', size: [iw, ih, pane.depth], position: [x, cy, z + pane.z], castShadow: false, unit: paneUnit(kind, drawn, z, pane, `${unitPlaceKey(z)}:${i}`) })
    for (const gap of drawn.gaps) parts.push({ material: 'spacer', size: [iw, ih, gap.depth], position: [x, cy, z + gap.z], castShadow: false, ring: SPACER_WIDTH })
    // The bars: those across lie between those that stand, so that no two share a face.
    const each = iw / panes.across
    for (let k = 1; k < panes.across; k++) frame([bar, ih, barDepth], [gx0 + each * k, cy, z])
    for (let k = 1; k < panes.down; k++)
      for (let j = 0; j < panes.across; j++) {
        const [from, to] = [gx0 + each * j + (j > 0 ? bar / 2 : 0), gx0 + each * (j + 1) - (j + 1 < panes.across ? bar / 2 : 0)]
        frame([to - from, bar, barDepth], [(from + to) / 2, gy0 + (ih * k) / panes.down, z])
      }
    // Its handles, on the upright away from its hinges.
    const pulled = x - hinges * (leafWidth / 2 - stile / 2)
    if (!thin) parts.push(...leversOf(pulled, -h / 2 + handleHeight(h), z, face, hinges, leverSize(leafWidth, top - bottom)))
    else if (-h / 2 + PULL_HEIGHT + PULL_TOP <= top)
      for (const side of [face, face === 1 ? -1 : 1] as const) {
        const mesh = barMesh(side)
        parts.push({ material: 'steel', size: mesh.size, position: [pulled, -h / 2 + PULL_HEIGHT, z + (side * LEAF_THICKNESS) / 2], castShadow: true, mesh, side })
      }
  })

  if (count === 2) {
    frame([thin ? STRIP.thin : STRIP.classic, top - bottom, STRIP.deep], [0, middle, z + (face * (LEAF_THICKNESS + STRIP.deep)) / 2], { over: true })
    // Dark, and closed: without it the back of the strip would be a light line in the gap.
    parts.push({ material: 'spacer', size: [LEAF_GAP, top - bottom, LEAF_THICKNESS - GAP_IN], position: [0, middle, z + (face * GAP_IN) / 2], castShadow: false })
  }
  // What is cut lower than it is drawn leaves out the parts that have no size.
  return parts.filter(({ size }) => size.every((v) => v > 0))
}
