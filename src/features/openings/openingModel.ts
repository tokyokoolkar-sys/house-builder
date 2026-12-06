// The parts that make up each opening, as boxes. Pure data, so the layout is testable;
// OpeningMeshes turns each part into a mesh.
import { WALL_THICKNESS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'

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
/** Gap between a leaf and the frame or floor, so the leaf never touches them. */
const LEAF_GAP = 0.005
const LEAF_THICKNESS = 0.04
/** How far the leaf sits inside the wall, from its centre to the nearer face. */
const LEAF_INSET = WALL_THICKNESS / 2 - LEAF_THICKNESS / 2 - 0.01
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
 * The parts of an opening, centred on its middle. flip moves the door leaves
 * and handles to the other face of the wall (and, for a single door, the other
 * hand). Frames are symmetric, so flip does not change them.
 */
export function openingParts(spec: OpeningSpec, flip: boolean): OpeningPart[] {
  const { width: w, height: h, fill, style, panes } = spec
  const parts: OpeningPart[] = []
  // A bare hole: the wall's cut faces are all there is.
  if (fill === 'none') return parts
  // Style is a matter of glass: a door keeps its own frame whatever the spec says.
  const modern = fill === 'glass' && style === 'modern'
  const frameWidth = modern ? STEEL_FRAME_WIDTH : FRAME_WIDTH
  const frame = (size: Vec3Tuple, position: Vec3Tuple) =>
    parts.push({ material: 'frame', size, position, castShadow: true })

  // Jambs and head sit inside the hole the wall builder cut.
  frame([frameWidth, h, FRAME_DEPTH], [-(w / 2 - frameWidth / 2), 0, 0])
  frame([frameWidth, h, FRAME_DEPTH], [w / 2 - frameWidth / 2, 0, 0])
  frame([w - 2 * frameWidth, frameWidth, FRAME_DEPTH], [0, h / 2 - frameWidth / 2, 0])

  // Face side of the leaves and handles: -1 is the wall's left face, +1 its right.
  const face = flip ? 1 : -1
  const leafZ = face * LEAF_INSET
  const handleZ = face * (LEAF_INSET + LEAF_THICKNESS / 2 + HANDLE_SIZE[2] / 2)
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
    frame([w - 2 * frameWidth, frameWidth, FRAME_DEPTH], [0, -h / 2 + frameWidth / 2, 0])
    if (!modern) {
      parts.push({
        material: 'frame',
        size: [w + 2 * LEDGE_OVERHANG, LEDGE_HEIGHT, WALL_THICKNESS + 2 * LEDGE_OVERHANG],
        position: [0, -h / 2 - LEDGE_HEIGHT / 2, 0],
        castShadow: true,
      })
    }
    parts.push({
      material: 'glass',
      size: [w - 2 * frameWidth, h - 2 * frameWidth, GLASS_THICKNESS],
      position: [0, 0, 0],
      castShadow: false,
    })
    // Bars between panes, evenly spaced inside the frame.
    const innerW = w - 2 * frameWidth
    const innerH = h - 2 * frameWidth
    const barWidth = modern ? STEEL_BAR_WIDTH : MULLION_HEIGHT
    for (let i = 1; i < panes.down; i++) {
      frame([innerW, barWidth, MULLION_DEPTH], [0, -innerH / 2 + (innerH * i) / panes.down, 0])
    }
    for (let i = 1; i < panes.across; i++) {
      frame([barWidth, innerH, MULLION_DEPTH], [-innerW / 2 + (innerW * i) / panes.across, 0, 0])
    }
  }
  return parts
}
