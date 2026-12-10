// The parts that make up each opening, as boxes. Pure data, so the layout is testable;
// OpeningMeshes turns each part into a mesh.
import { WALL_THICKNESS } from '../../core/constants'
import type { Opening, OpeningSpec, Wall } from '../../core/types'
import { wallSides, wallThickness } from '../../core/wallFaces'

/** frame and leaf take the opening's own finishes; the handles are brass and the glass clear */
export type PartMaterial = 'frame' | 'leaf' | 'brass' | 'glass'
export type Vec3Tuple = [number, number, number]

export interface OpeningPart {
  material: PartMaterial
  size: Vec3Tuple
  /** relative to the opening's centre: x along the wall, y up, z across it */
  position: Vec3Tuple
  castShadow: boolean
}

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
const LEAF_GAP = 0.005
const LEAF_THICKNESS = 0.04
/** A leaf's centre sits this far inside the face it hangs on, so it stays inside the frame. */
const LEAF_FROM_FACE = LEAF_THICKNESS / 2 + 0.01
const HANDLE_SIZE: Vec3Tuple = [0.05, 0.05, 0.04]
const HANDLE_HEIGHT = 1.0
/** single door: handle this far in from the leaf's free edge */
const HANDLE_EDGE_INSET = 0.1
/** double door: both handles sit near the meeting edge, this far from the centre line */
const HANDLE_CENTRE_OFFSET = 0.06
const LEDGE_HEIGHT = 0.03
/** the sill ledge overhangs each face of the wall by this much */
const LEDGE_OVERHANG = 0.05
const GLASS_THICKNESS = 0.01
const MULLION_HEIGHT = 0.04
const MULLION_DEPTH = 0.03
/** a modern window's thin frame and glazing bars */
const STEEL_FRAME_WIDTH = 0.03
const STEEL_BAR_WIDTH = 0.02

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
 * across the wall they stand (openingSite); left out, a frame centred in a 15 cm wall.
 */
export function openingParts(spec: OpeningSpec, flip: boolean, site: OpeningSite = DEFAULT_SITE): OpeningPart[] {
  const { width: w, height: h, fill, style, panes } = spec
  const parts: OpeningPart[] = []
  // A bare hole: the wall's cut faces are all there is.
  if (fill === 'none') return parts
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
  const handleZ = leafZ + face * (LEAF_THICKNESS / 2 + HANDLE_SIZE[2] / 2)
  const leafTop = h / 2 - FRAME_WIDTH
  const leafBottom = -h / 2 + LEAF_GAP
  const leafHeight = leafTop - leafBottom
  const leafY = (leafTop + leafBottom) / 2
  const handleY = -h / 2 + HANDLE_HEIGHT

  if (fill === 'door') {
    const leafWidth = w - 2 * FRAME_WIDTH - 2 * LEAF_GAP
    parts.push({ material: 'leaf', size: [leafWidth, leafHeight, LEAF_THICKNESS], position: [0, leafY, leafZ], castShadow: true })
    // flip mirrors the hand too: the handle moves to the other free edge.
    const hand = flip ? -1 : 1
    const handleX = hand * (leafWidth / 2 - HANDLE_EDGE_INSET)
    parts.push({ material: 'brass', size: HANDLE_SIZE, position: [handleX, handleY, handleZ], castShadow: true })
  } else if (fill === 'doubleDoor') {
    const leafWidth = (w - 2 * FRAME_WIDTH - 2 * LEAF_GAP - LEAF_GAP) / 2
    for (const side of [-1, 1]) {
      const x = side * (leafWidth / 2 + LEAF_GAP / 2)
      parts.push({ material: 'leaf', size: [leafWidth, leafHeight, LEAF_THICKNESS], position: [x, leafY, leafZ], castShadow: true })
      const handleX = side * HANDLE_CENTRE_OFFSET
      parts.push({ material: 'brass', size: HANDLE_SIZE, position: [handleX, handleY, handleZ], castShadow: true })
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
    parts.push({
      material: 'glass',
      size: [w - 2 * frameWidth, h - 2 * frameWidth, GLASS_THICKNESS],
      position: [0, 0, across],
      castShadow: false,
    })
    // Bars between panes, evenly spaced inside the frame.
    const innerW = w - 2 * frameWidth
    const innerH = h - 2 * frameWidth
    const barWidth = modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT
    for (let i = 1; i < panes.down; i++) {
      frame([innerW, barWidth, MULLION_DEPTH], [0, -innerH / 2 + (innerH * i) / panes.down, across])
    }
    for (let i = 1; i < panes.across; i++) {
      frame([barWidth, innerH, MULLION_DEPTH], [-innerW / 2 + (innerW * i) / panes.across, 0, across])
    }
  }
  return parts
}
