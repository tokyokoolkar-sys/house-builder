// The parts that make up each opening, as boxes. Pure data, so the layout is testable;
// OpeningMeshes turns each part into a mesh.
import { WALL_THICKNESS } from '../../core/constants'
import { archRise, openingShape, shapeOutline, springing } from '../../core/openingShape'
import type { GlassUnit, GlassUnitKind, Opening, OpeningSpec, Wall } from '../../core/types'
import { drawnUnit, type DrawnLayer, type DrawnUnit } from '../glass/glassUnit'
import { glassUnitData, unitPlaceKey, type GlassUnitData } from '../../scene/gi/glass/unitData'
import type { CornerCut } from './corner'
import { wallSides, wallThickness } from '../../core/wallFaces'
import { panesShown } from './panesShown'
import { LEVER_PLATE_TOP, leverMesh } from './handles'

/** frame and leaf take the opening's own finishes; the handles are brass, a sliding door's rails and bars steel, and the glass clear; v34: a glass unit's spacers are dark grey */
export type PartMaterial = 'frame' | 'leaf' | 'brass' | 'steel' | 'glass' | 'spacer'
export type Vec3Tuple = [number, number, number]

/** v57: a part's triangles, relative to its position (OpeningPart.mesh) */
export interface PartMesh {
  positions: number[]
  normals: number[]
  uvs: number[]
  indices: number[]
}

/** v57: a handle's triangles, made once and shared by all the doors of its size */
export interface HandleMesh extends PartMesh {
  /** says which triangles they are, so that two parts can be told apart without reading them */
  id: string
  /** the box round them */
  size: Vec3Tuple
}

export interface OpeningPart {
  material: PartMaterial
  /** a box's size; for a part with an `outline`, the box round it; for a `mesh`, the box round its triangles */
  size: Vec3Tuple
  /**
   * relative to the opening's centre: x along the wall, y up, z across it; for an `outline`, the middle of its box. For a `mesh`
   * it is the origin the triangles are relative to: a lever's axis on its leaf's face, a bar's middle on its panel's face (the
   * lever's mesh is not centred on it, so that its axis stays where the 1 m height puts it).
   */
  position: Vec3Tuple
  castShadow: boolean
  /** v57: a part that is neither a box nor an outline (a handle): triangles relative to `position` */
  mesh?: HandleMesh
  /** v57: which face of the door a handle stands on, 1 the wall's right */
  side?: 1 | -1
  /**
   * v16: a box whose ends are cut on a slant, for a corner window's mitre: each end (at -x, then at +x) moves this
   * many metres along x for each metre across (z) from the box's middle. Missing, both ends are square.
   */
  slant?: [start: number, end: number]
  /**
   * v16: a part that is no box (an arch's head, a ring, shaped glass, a leaf under an arch): a convex outline of x and
   * y, counter-clockwise seen from +z and relative to the opening's centre, standing `size[2]` deep about
   * `position[2]` (SPEC v16 rule 6).
   */
  outline?: [x: number, y: number][]
  /**
   * v34: a box with a rectangular hole through its depth, leaving a band this many metres wide all round: a glass
   * unit's spacer (SPEC v34 rule 5). Missing, the box is solid.
   */
  ring?: number
  /** v57: it lies on parts of its own material (the strip where two leaves meet): seen through, as in a ghost, the two would show as one darker strip */
  over?: true
  /**
   * v35 (SPEC v35 rule 4): on every glass part, the unit it is a pane of (unitData.ts). Its key is the unit's place in
   * the opening (its centre across the wall); the site puts the opening's id in front (ownedUnit). The part's local +Z
   * (its size[2]) is the unit's axis.
   */
  unit?: GlassUnitData
}

/**
 * v57: how glass from the floor is drawn, as it is handed down to all that draws an opening (openingLook.ts, slidesIn): true for a sliding
 * door's panels, 'swings' for a glass door's leaves, false for everything that is drawn by its filling alone.
 */
export type Slides = boolean | 'swings'

/** Width of the frame members (jambs, head, sill rail). */
export const FRAME_WIDTH = 0.05
/** The frame reaches 0.02 m past each face of the wall, so it reads from both sides. */
export const FRAME_DEPTH = WALL_THICKNESS + 0.04
/** SPEC v12 rule 12: a frame set Outside or Inside is this deep through the wall... */
export const RECESSED_FRAME_DEPTH = 0.08
/** ...and stands this far proud of the face it is set to. */
const FRAME_PROUD = 0.02
/** A recessed frame's inner edge lies this far inside its face. */
const RECESS_IN = RECESSED_FRAME_DEPTH - FRAME_PROUD
/** Gap between a leaf and the frame or floor, so the leaf never touches them. */
export const LEAF_GAP = 0.005
export const LEAF_THICKNESS = 0.04
/** A leaf's centre sits this far inside the face it hangs on, so it stays inside the frame. */
const LEAF_FROM_FACE = LEAF_THICKNESS / 2 + 0.01
/** v57 (SPEC v57 rule 43): a lever's axis stands this high above the sill, at most 1 m */
export const handleHeight = (h: number) => Math.min(1, 0.6 * h)
/** v57: a lever's size is the leaf's, up to this: 0.4 m wide and 0.8 m high */
export const leverSize = (leafWidth: number, leafHeight: number) => Math.min(1, leafWidth / 0.4, leafHeight / 0.8)
/** v57: a lever's axis is this far in from the leaf's free edge */
const LEVER_INSET = 0.065
/** v57: a double door's levers sit this far from the centre line */
const LEVER_CENTRE = 0.06
const LEDGE_HEIGHT = 0.03
/** the sill ledge overhangs each face of the wall by this much */
const LEDGE_OVERHANG = 0.05
export const MULLION_HEIGHT = 0.04
const MULLION_DEPTH = 0.03
/** v34 (SPEC v34 rule 6): a bar across the glass stands this much deeper than the drawn unit, so it shows on both faces */
const BAR_PAST_UNIT = 0.01
/** v34 (SPEC v34 rule 5): a spacer's width in the pane's plane */
export const SPACER_WIDTH = 0.01
/** a modern window's thin frame and glazing bars */
export const STEEL_FRAME_WIDTH = 0.03
export const STEEL_BAR_WIDTH = 0.02

/**
 * Where an opening's frame, leaves and ledge stand across its wall, in the opening's own frame: z runs across the
 * wall, positive towards its right face (so the left normal is -z).
 */
export interface OpeningSite {
  /** the frame's depth through the wall, metres */
  frameDepth: number
  /** z of the frame's centre; the glass and the bars stand on it too */
  frameZ: number
  /** z of a leaf hung on each face */
  leafZ: Record<'left' | 'right', number>
  /** z and depth of the sill ledge */
  ledge: { z: number; depth: number }
}

/** The frame's centre, signed metres from the wall's line along its left normal (SPEC v12 rule 12). */
export function frameCentre(wall: Pick<Wall, 'thickness' | 'offset'>, opening: Pick<Opening, 'depth'>): number {
  const sides = wallSides(wall)
  // A recessed frame's outer surface stands FRAME_PROUD past its face: its centre sits that much inside.
  if (opening.depth === 'left') return sides.left - FRAME_PROUD
  if (opening.depth === 'right') return -(sides.right - FRAME_PROUD)
  return wall.offset ?? 0
}

/** The frame's depth through the wall, metres: 8 cm when set to a face, else the wall's thickness plus 4 cm. */
export function frameDepth(wall: Pick<Wall, 'thickness'>, opening: Pick<Opening, 'depth'>): number {
  return opening.depth === 'left' || opening.depth === 'right' ? RECESSED_FRAME_DEPTH : wallThickness(wall) + 0.04
}

/** Where an opening stands across its wall (SPEC v12 rule 12). A frame centred in a 15 cm wall gives DEFAULT_SITE. */
export function openingSite(wall: Pick<Wall, 'thickness' | 'offset'>, opening: Pick<Opening, 'depth'>): OpeningSite {
  const sides = wallSides(wall)
  // "+ 0" turns -0 into 0, so a centred frame reads as it did before v12.
  const frameZ = -frameCentre(wall, opening) + 0
  const leafZ = { left: -(sides.left - LEAF_FROM_FACE), right: sides.right - LEAF_FROM_FACE }
  if (opening.depth !== 'left' && opening.depth !== 'right') {
    return {
      frameDepth: frameDepth(wall, opening),
      frameZ,
      leafZ,
      ledge: { z: frameZ, depth: wallThickness(wall) + 2 * LEDGE_OVERHANG },
    }
  }
  // The ledge goes on that face only: from RECESS_IN inside it to LEDGE_OVERHANG past it.
  const face = opening.depth
  const sign = face === 'left' ? -1 : 1
  return {
    frameDepth: RECESSED_FRAME_DEPTH,
    frameZ,
    leafZ,
    ledge: { z: sign * (sides[face] + (LEDGE_OVERHANG - RECESS_IN) / 2), depth: RECESS_IN + LEDGE_OVERHANG },
  }
}

/** The site of a frame centred in a 15 cm wall, as before v12. */
export const DEFAULT_SITE: OpeningSite = {
  frameDepth: FRAME_DEPTH,
  frameZ: 0,
  leafZ: { left: -(WALL_THICKNESS / 2 - LEAF_FROM_FACE), right: WALL_THICKNESS / 2 - LEAF_FROM_FACE },
  ledge: { z: 0, depth: WALL_THICKNESS + 2 * LEDGE_OVERHANG },
}

/**
 * The parts of an opening, centred on its middle. flip moves the door leaves
 * and handles to the other face of the wall (and, for a single door, the other
 * hand). Frames are symmetric, so flip does not change them. The site says where
 * across the wall they stand (openingSite); left out, a frame centred in a 15 cm wall. v34: the glass is drawn as the
 * unit's panes, with spacers between them on rectangles and corner windows (SPEC v34 rules 3-6); left out, Thin.
 */
export function openingParts(spec: OpeningSpec, flip: boolean, site: OpeningSite = DEFAULT_SITE, corners: readonly CornerCut[] = [], unit?: GlassUnit): OpeningPart[] {
  const { width: w, height: h, fill, style } = spec
  const panes = panesShown(spec)
  const parts: OpeningPart[] = []
  // A bare hole: the wall's cut faces are all there is.
  if (fill === 'none') return parts
  // v34: the unit as it fits this frame (SPEC v34 rule 4); a corner window's halves both fit the shallower of their two
  // frames, so their layers are the same where they meet (rule 10).
  const fits = corners.flatMap((cut) => (cut.fitDepth === undefined ? [] : [cut.fitDepth]))
  const fitDepth = fits.length && fill === 'glass' ? Math.min(site.frameDepth, ...fits) : site.frameDepth
  const drawn = drawnUnit(unit, fitDepth)
  const kind = unit?.kind ?? 'thin'
  if (openingShape(spec) !== 'rect') return shapedParts(spec, flip, site, drawn, kind)
  // v16: one half of a corner window, mitred to its twin (SPEC v16 rule 10); v44: at one end or at both.
  if (corners.length && fill === 'glass') return cornerParts(spec, site, corners, drawn, kind)
  // Style is a matter of glass: a door keeps its own frame whatever the spec says.
  const modern = fill === 'glass' && style === 'modern'
  const frameWidth = modern ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const frame = (size: Vec3Tuple, position: Vec3Tuple) =>
    parts.push({ material: 'frame', size, position, castShadow: true })
  const depth = site.frameDepth
  const across = site.frameZ

  // Jambs and head sit inside the hole the wall builder cut.
  frame([frameWidth, h, depth], [-(w / 2 - frameWidth / 2), 0, across])
  frame([frameWidth, h, depth], [w / 2 - frameWidth / 2, 0, across])
  frame([w - 2 * frameWidth, frameWidth, depth], [0, h / 2 - frameWidth / 2, across])

  // Face side of the leaves and handles: -1 is the wall's left face, +1 its right.
  const face = flip ? 1 : -1
  const leafZ = flip ? site.leafZ.right : site.leafZ.left
  const leafTop = h / 2 - FRAME_WIDTH
  const leafBottom = -h / 2 + LEAF_GAP
  const leafHeight = leafTop - leafBottom
  const leafY = (leafTop + leafBottom) / 2
  const handleY = -h / 2 + handleHeight(h)

  if (fill === 'door') {
    const leafWidth = w - 2 * FRAME_WIDTH - 2 * LEAF_GAP
    parts.push({ material: 'leaf', size: [leafWidth, leafHeight, LEAF_THICKNESS], position: [0, leafY, leafZ], castShadow: true })
    // flip mirrors the hand too: the levers move to the other free edge, and point to the hinges on the same side as it.
    const size = leverSize(leafWidth, leafHeight)
    parts.push(...leversOf(-face * (leafWidth / 2 - LEVER_INSET * size), handleY, leafZ, face, face, size))
  } else if (fill === 'doubleDoor') {
    const leafWidth = (w - 2 * FRAME_WIDTH - 2 * LEAF_GAP - LEAF_GAP) / 2
    for (const side of [-1, 1] as const) {
      const x = side * (leafWidth / 2 + LEAF_GAP / 2)
      parts.push({ material: 'leaf', size: [leafWidth, leafHeight, LEAF_THICKNESS], position: [x, leafY, leafZ], castShadow: true })
      // each leaf's levers point to its own hinges, at the centre line.
      const size = leverSize(leafWidth, leafHeight)
      parts.push(...leversOf(side * LEVER_CENTRE * size, handleY, leafZ, face, side, size))
    }
  } else {
    // Windows: a bottom rail and, on a classic one, a sill ledge that overhangs both faces.
    frame([w - 2 * frameWidth, frameWidth, depth], [0, -h / 2 + frameWidth / 2, across])
    if (!modern) {
      parts.push({
        material: 'frame',
        size: [w + 2 * LEDGE_OVERHANG, LEDGE_HEIGHT, site.ledge.depth],
        position: [0, -h / 2 - LEDGE_HEIGHT / 2, site.ledge.z],
        castShadow: true,
      })
    }
    // Bars between panes, evenly spaced inside the frame.
    const innerW = w - 2 * frameWidth
    const innerH = h - 2 * frameWidth
    // v34: each pane of the unit, and a spacer ring round the inside of the frame in each air gap (SPEC v34 rules 3, 5).
    for (const pane of drawn.panes) {
      parts.push({ material: 'glass', size: [innerW, innerH, pane.depth], position: [0, 0, across + pane.z], castShadow: false, unit: paneUnit(kind, drawn, across, pane) })
    }
    for (const gap of drawn.gaps) {
      parts.push({ material: 'spacer', size: [innerW, innerH, gap.depth], position: [0, 0, across + gap.z], castShadow: false, ring: SPACER_WIDTH })
    }
    const barWidth = modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT
    const barDepth = barDepthFor(drawn)
    for (let i = 1; i < panes.down; i++) {
      frame([innerW, barWidth, barDepth], [0, -innerH / 2 + (innerH * i) / panes.down, across])
    }
    for (let i = 1; i < panes.across; i++) {
      frame([barWidth, innerH, barDepth], [-innerW / 2 + (innerW * i) / panes.across, 0, across])
    }
  }
  return parts
}

/**
 * v35 (SPEC v35 rule 4): the unit data of the pane `pane` of the unit `drawn` standing on `across`: its z from the
 * unit's centre, the unit's depth and its glass (the panes' depths added up). `place` is the start of its key.
 */
export function paneUnit(kind: GlassUnitKind, drawn: DrawnUnit, across: number, pane: DrawnLayer, place = unitPlaceKey(across)): GlassUnitData {
  const glass = drawn.panes.reduce((sum, p) => sum + p.depth, 0)
  return glassUnitData(place, kind, pane.z, drawn.depth, glass)
}

/** v34 (SPEC v34 rule 6): a bar across the glass is at least the drawn unit's depth and 1 cm deep, else as before. */
export const barDepthFor = (drawn: DrawnUnit) => Math.max(MULLION_DEPTH, drawn.depth + BAR_PAST_UNIT)

/**
 * v57 (SPEC v57 rule 43): a brass lever on each face of a leaf, the one on `face` first, each standing on its own face with its
 * back on the leaf. Both point to `towards`, the hinges.
 */
export function leversOf(x: number, y: number, leafZ: number, face: 1 | -1, towards: 1 | -1, size: number): OpeningPart[] {
  const sides: (1 | -1)[] = [face, face === 1 ? -1 : 1]
  return sides.map((side): OpeningPart => {
    const mesh = leverMesh(towards, side, size)
    return { material: 'brass', size: mesh.size, position: [x, y, leafZ + (side * LEAF_THICKNESS) / 2], castShadow: true, mesh, side }
  })
}

/** v57: how far from the middle a convex outline reaches at the height `y` (0 where it does not reach). */
function halfWidthAt(outline: readonly Point2[], y: number): number {
  const xs = outline.flatMap(([x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length]
    if (y0 === y1 || (y0 - y) * (y1 - y) > 0) return []
    return [x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)]
  })
  return xs.length ? (Math.max(...xs) - Math.min(...xs)) / 2 : 0
}

// v16: arched and round openings (SPEC v16 rule 6). Their frames, glass and leaves follow the hole's outline.

type Point2 = [x: number, y: number]

const signedArea2 = (points: readonly Point2[]) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    return sum + x * ny - nx * y
  }, 0) / 2

/** The outline wound counter-clockwise, as a part's outline must be. */
const counterClockwise = (points: Point2[]): Point2[] => (signedArea2(points) < 0 ? [...points].reverse() : points)

/** The part of a convex outline inside another convex, counter-clockwise one (Sutherland and Hodgman). */
export function clipConvex(subject: readonly Point2[], clipper: readonly Point2[]): Point2[] {
  let kept = [...subject]
  clipper.forEach(([ax, ay], i) => {
    const [bx, by] = clipper[(i + 1) % clipper.length]
    if (Math.hypot(bx - ax, by - ay) < 1e-12) return
    const side = ([x, y]: Point2) => (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    const input = kept
    kept = []
    input.forEach((p, j) => {
      const q = input[(j + 1) % input.length]
      const [dp, dq] = [side(p), side(q)]
      if (dp >= -1e-12) kept.push(p)
      if ((dp >= -1e-12) !== (dq >= -1e-12)) {
        const t = dp / (dp - dq)
        kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
      }
    })
  })
  return kept
}

/** A rectangle's outline, counter-clockwise. */
const rectangle = (x0: number, x1: number, y0: number, y1: number): Point2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

/** An arch's head circle, in the opening's own frame from its sill (as shapeOutline lays it out). */
function archCircle(spec: OpeningSpec): { cz: number; radius: number } {
  const half = spec.width / 2
  const rise = archRise(spec)
  const radius = (half * half + rise * rise) / (2 * rise)
  return { cz: springing(spec) + rise - radius, radius }
}

/**
 * The hole's outline `inset` in from its sides and head, and `bottom` up from its sill, centred on the opening's
 * middle: the curves stay concentric with the hole's, so a frame between the two is one width all round.
 */
export function insetOutline(spec: OpeningSpec, inset: number, bottom: number): Point2[] {
  const { width: w, height: h } = spec
  const shape = openingShape(spec)
  let inner: OpeningSpec
  if (shape === 'round') {
    inner = { ...spec, width: w - 2 * inset, height: w - 2 * inset }
    bottom = inset
  } else if (shape === 'arch') {
    const { radius } = archCircle(spec)
    const half = w / 2 - inset
    const r = radius - inset
    inner = { ...spec, width: 2 * half, height: h - inset - bottom, rise: r - Math.sqrt(Math.max(0, r * r - half * half)) }
  } else {
    inner = { ...spec, width: w - 2 * inset, height: h - inset - bottom }
  }
  return shapeOutline(inner).map((p): Point2 => [p.x, p.z + bottom - h / 2])
}

/** v57: all of an opening's hole as one part, its frame's depth across the wall: what its ghost shades. */
export function holePart(spec: OpeningSpec, site: OpeningSite): OpeningPart {
  if (openingShape(spec) !== 'rect') return outlinePart('glass', insetOutline(spec, 0, 0), site.frameZ, site.frameDepth, false)
  return { material: 'glass', size: [spec.width, spec.height, site.frameDepth], position: [0, 0, site.frameZ], castShadow: false }
}

/** A part standing on an outline; its size and position are the box round it. */
function outlinePart(material: PartMaterial, outline: Point2[], z: number, depth: number, castShadow = true): OpeningPart {
  const xs = outline.map(([x]) => x)
  const ys = outline.map(([, y]) => y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { material, size: [x1 - x0, y1 - y0, depth], position: [(x0 + x1) / 2, (y0 + y1) / 2, z], castShadow, outline: counterClockwise(outline) }
}

/**
 * The band of frame along a curved run of the outline (`curve`, in order along it), `width` in towards `centre`:
 * one convex quad per step, so it bends as the head does.
 */
function bentBand(curve: readonly Point2[], centre: Point2, radius: number, width: number): Point2[][] {
  const inward = ([x, y]: Point2): Point2 => [centre[0] + ((x - centre[0]) * (radius - width)) / radius, centre[1] + ((y - centre[1]) * (radius - width)) / radius]
  const quads: Point2[][] = []
  for (let i = 0; i + 1 < curve.length; i++) quads.push([curve[i], curve[i + 1], inward(curve[i + 1]), inward(curve[i])])
  return quads
}

function shapedParts(spec: OpeningSpec, flip: boolean, site: OpeningSite, drawn: DrawnUnit, kind: GlassUnitKind): OpeningPart[] {
  const { width: w, height: h, fill, style } = spec
  const panes = panesShown(spec)
  const parts: OpeningPart[] = []
  const shape = openingShape(spec)
  const modern = fill === 'glass' && style === 'modern'
  const frameWidth = modern ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const depth = site.frameDepth
  const across = site.frameZ
  const isDoor = fill === 'door' || fill === 'doubleDoor'
  const frame = (size: Vec3Tuple, position: Vec3Tuple) => parts.push({ material: 'frame', size, position, castShadow: true })
  const outline = shapeOutline(spec).map((p): Point2 => [p.x, p.z - h / 2])

  if (shape === 'round') {
    // A ring: the whole circle, a frame's width deep in.
    const ring = [...outline, outline[0]]
    for (const quad of bentBand(ring, [0, 0], w / 2, frameWidth)) parts.push(outlinePart('frame', quad, across, depth))
  } else {
    // Straight jambs up to the springing, then a head bent along the arch.
    const spring = springing(spec)
    if (spring > 1e-6) {
      frame([frameWidth, spring, depth], [-(w / 2 - frameWidth / 2), -h / 2 + spring / 2, across])
      frame([frameWidth, spring, depth], [w / 2 - frameWidth / 2, -h / 2 + spring / 2, across])
    }
    const { cz, radius } = archCircle(spec)
    const head = outline.filter(([, y]) => y >= spring - h / 2 - 1e-9)
    // From the right springing round to the left one, as the outline runs.
    const start = head.findIndex(([x, y]) => Math.abs(x - w / 2) < 1e-9 && Math.abs(y - (spring - h / 2)) < 1e-9)
    const ordered = start > 0 ? [...head.slice(start), ...head.slice(0, start)] : head
    for (const quad of bentBand(ordered, [0, cz - h / 2], radius, frameWidth)) parts.push(outlinePart('frame', quad, across, depth))
  }

  const face = flip ? 1 : -1
  const leafZ = flip ? site.leafZ.right : site.leafZ.left
  const leafBottom = -h / 2 + LEAF_GAP
  const leafHeight = h / 2 - FRAME_WIDTH - leafBottom
  const handleY = -h / 2 + handleHeight(h)

  if (isDoor) {
    // Each leaf is its share of the doorway, its head cut to the arch inside the frame.
    const under = insetOutline(spec, FRAME_WIDTH, 0)
    const leaf = (x0: number, x1: number) => {
      const shaped = clipConvex(rectangle(x0, x1, leafBottom, h / 2), under)
      if (shaped.length >= 3) parts.push(outlinePart('leaf', shaped, leafZ, LEAF_THICKNESS))
    }
    if (fill === 'door') {
      const leafWidth = w - 2 * FRAME_WIDTH - 2 * LEAF_GAP
      leaf(-leafWidth / 2, leafWidth / 2)
      // v57: under the arch a lever stays inside the leaf's outline at the top of its plate (SPEC v57 rule 43).
      const size = leverSize(leafWidth, leafHeight)
      const edge = Math.min(leafWidth / 2, halfWidthAt(under, handleY + LEVER_PLATE_TOP * size))
      parts.push(...leversOf(-face * (edge - LEVER_INSET * size), handleY, leafZ, face, face, size))
    } else {
      const leafWidth = (w - 2 * FRAME_WIDTH - 2 * LEAF_GAP - LEAF_GAP) / 2
      for (const side of [-1, 1] as const) {
        const x = side * (leafWidth / 2 + LEAF_GAP / 2)
        leaf(x - leafWidth / 2, x + leafWidth / 2)
        const size = leverSize(leafWidth, leafHeight)
        parts.push(...leversOf(side * LEVER_CENTRE * size, handleY, leafZ, face, side, size))
      }
    }
    return parts
  }

  // Windows. An arch has a bottom rail as a rectangle does; a ring needs none.
  if (shape === 'arch') frame([w - 2 * frameWidth, frameWidth, depth], [0, -h / 2 + frameWidth / 2, across])
  if (!modern) {
    // The classic ledge stays under the sill, whatever the shape.
    parts.push({
      material: 'frame',
      size: [w + 2 * LEDGE_OVERHANG, LEDGE_HEIGHT, site.ledge.depth],
      position: [0, -h / 2 - LEDGE_HEIGHT / 2, site.ledge.z],
      castShadow: true,
    })
  }
  const glass = insetOutline(spec, frameWidth, frameWidth)
  // v34: the unit's panes, layered on the outline; a curved outline has no spacer (SPEC v34 rule 5, a known miss).
  for (const pane of drawn.panes) parts.push({ ...outlinePart('glass', glass, across + pane.z, pane.depth, false), unit: paneUnit(kind, drawn, across, pane) })
  // Bars where a rectangle would have them, each cut to the glass.
  const innerW = w - 2 * frameWidth
  const innerH = h - 2 * frameWidth
  const barWidth = modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT
  const barDepth = barDepthFor(drawn)
  const bar = (x0: number, x1: number, y0: number, y1: number) => {
    const shaped = clipConvex(rectangle(x0, x1, y0, y1), glass)
    if (shaped.length >= 3 && Math.abs(signedArea2(shaped)) > 1e-9) parts.push(outlinePart('frame', shaped, across, barDepth))
  }
  for (let i = 1; i < panes.down; i++) {
    const y = -innerH / 2 + (innerH * i) / panes.down
    bar(-innerW / 2, innerW / 2, y - barWidth / 2, y + barWidth / 2)
  }
  for (let i = 1; i < panes.across; i++) {
    const x = -innerW / 2 + (innerW * i) / panes.across
    bar(x - barWidth / 2, x + barWidth / 2, -innerH / 2, innerH / 2)
  }
  return parts
}

/**
 * v16: a rect window that is one half of a corner window (SPEC v16 rule 10): no jamb at the corner; its head, bottom
 * rail, ledge, glass and crossbars run to the mitre plane (`cut`), where its twin's meet them; the bars across share
 * the glass as it now runs. v34: each pane and spacer of the unit is cut at the mitre at its own depth (SPEC v34 rule 10).
 * v44 (SPEC v44 F6): a window joined at both ends has a mitre at each and no jamb at all.
 */
function cornerParts(spec: OpeningSpec, site: OpeningSite, cuts: readonly CornerCut[], drawn: DrawnUnit, kind: GlassUnitKind): OpeningPart[] {
  const { width: w, height: h, style } = spec
  const panes = panesShown(spec)
  const parts: OpeningPart[] = []
  const modern = style === 'modern'
  const frameWidth = modern ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const depth = site.frameDepth
  const across = site.frameZ
  // The cut at each end, -x then +x: null where that end has a jamb.
  const ends = ([-1, 1] as const).map((at) => cuts.find((cut) => cut.at === at) ?? null)
  /** the mitre's x at a depth z across the wall */
  const mitreAt = (cut: CornerCut, z: number) => cut.x + cut.slope * (z - cut.z)
  /**
   * a member between its ends at `far` (its x on a side with a jamb, + or -) and each mitre, the corner ends slanted
   * along their mitres
   */
  const run = (material: PartMaterial, far: number, y: number, tall: number, z: number, deep: number, castShadow = true, unit?: GlassUnitData) => {
    const [x0, x1] = ends.map((cut, i) => (cut ? mitreAt(cut, z) : (i === 0 ? -1 : 1) * far))
    const slant: OpeningPart['slant'] = [ends[0]?.slope ?? 0, ends[1]?.slope ?? 0]
    parts.push({ material, size: [x1 - x0, tall, deep], position: [(x0 + x1) / 2, y, z], castShadow, slant, ...(unit ? { unit } : {}) })
  }
  const inner = w / 2 - frameWidth
  const plain = ([-1, 1] as const).filter((_, i) => !ends[i])

  // A jamb at each end that is no corner's.
  for (const side of plain) parts.push({ material: 'frame', size: [frameWidth, h, depth], position: [side * (w / 2 - frameWidth / 2), 0, across], castShadow: true })
  run('frame', inner, h / 2 - frameWidth / 2, frameWidth, across, depth)
  run('frame', inner, -h / 2 + frameWidth / 2, frameWidth, across, depth)
  if (!modern) run('frame', w / 2 + LEDGE_OVERHANG, -h / 2 - LEDGE_HEIGHT / 2, LEDGE_HEIGHT, site.ledge.z, site.ledge.depth)
  const innerH = h - 2 * frameWidth
  for (const pane of drawn.panes) run('glass', inner, 0, innerH, across + pane.z, pane.depth, false, paneUnit(kind, drawn, across, pane))
  // The spacer in each gap: along the head and the bottom rail to the mitres, and up each jamb between them.
  for (const gap of drawn.gaps) {
    const z = across + gap.z
    run('spacer', inner, innerH / 2 - SPACER_WIDTH / 2, SPACER_WIDTH, z, gap.depth, false)
    run('spacer', inner, -innerH / 2 + SPACER_WIDTH / 2, SPACER_WIDTH, z, gap.depth, false)
    for (const side of plain) {
      parts.push({ material: 'spacer', size: [SPACER_WIDTH, innerH - 2 * SPACER_WIDTH, gap.depth], position: [side * inner - (side * SPACER_WIDTH) / 2, 0, z], castShadow: false })
    }
  }
  const barWidth = modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT
  const barDepth = barDepthFor(drawn)
  for (let i = 1; i < panes.down; i++) run('frame', inner, -innerH / 2 + (innerH * i) / panes.down, barWidth, across, barDepth)
  const [left, right] = ends.map((cut, i) => (cut ? mitreAt(cut, across) : (i === 0 ? -1 : 1) * inner))
  // Counted from the jamb when there is one at +x only, as v16 laid them, so a one-corner window is drawn as before.
  const fromRight = ends[0] !== null && ends[1] === null
  for (let i = 1; i < panes.across; i++) {
    const x = fromRight ? right - ((right - left) * i) / panes.across : left + ((right - left) * i) / panes.across
    parts.push({ material: 'frame', size: [barWidth, innerH, barDepth], position: [x, 0, across], castShadow: true })
  }
  return parts
}
