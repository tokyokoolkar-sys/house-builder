// A wall as boxes: around its openings' holes, and joined cleanly to its neighbours.
import { OPENING_SIZES, WALL_THICKNESS } from '../../core/constants'
import type { Id, Opening, Side, Wall, WallColor } from '../../core/types'
import { pointKey, TOLERANCE } from './planar'
import { wallLength } from './wallMath'

/** `from`/`to` are metres along the wall from a; `bottom`/`top` are heights. */
export interface WallBox {
  from: number
  to: number
  bottom: number
  top: number
}

/** How far a wall's mesh runs past its a and b ends; negative stops short. */
export type EndExtensions = [atA: number, atB: number]

export function wallBoxes(
  length: number,
  openings: readonly Opening[],
  cutHeight: number,
  [atA, atB]: EndExtensions,
): WallBox[] {
  const boxes: WallBox[] = []
  const add = (from: number, to: number, bottom: number, top: number) => {
    const box = { from, to, bottom: Math.min(bottom, cutHeight), top: Math.min(top, cutHeight) }
    if (box.to - box.from > TOLERANCE && box.top - box.bottom > TOLERANCE) boxes.push(box)
  }

  const end = length + atB
  // Not "-atA", which would be -0 for a flush end.
  let cursor = 0 - atA
  for (const { kind, offset } of [...openings].sort((p, q) => p.offset - q.offset)) {
    const { width, height, sill } = OPENING_SIZES[kind]
    // Held inside what is left of the wall, in case a hand-edited file overlaps.
    const holeStart = Math.min(end, Math.max(cursor, offset - width / 2))
    const holeEnd = Math.min(end, Math.max(holeStart, offset + width / 2))
    add(cursor, holeStart, 0, cutHeight)
    add(holeStart, holeEnd, 0, sill)
    add(holeStart, holeEnd, sill + height, cutHeight)
    cursor = holeEnd
  }
  add(cursor, end, 0, cutHeight)
  return boxes
}

/**
 * Walls are centred on their segment, so a corner would leave a notch and two
 * overlapping walls would flicker. At each junction one direction runs through
 * (reaching over the corner if it ends there) and the other butts against it.
 */
export function wallEnds(walls: readonly Wall[]): Map<Id, EndExtensions> {
  const result = new Map<Id, EndExtensions>()
  const junctions = new Map<string, { ends: EndExtensions; end: 0 | 1; alongX: boolean }[]>()
  for (const wall of walls) {
    const ends: EndExtensions = [0, 0]
    result.set(wall.id, ends)
    const alongX = Math.abs(wall.b.z - wall.a.z) < TOLERANCE
    ;[wall.a, wall.b].forEach((point, end) => {
      const key = pointKey(point)
      junctions.set(key, [...(junctions.get(key) ?? []), { ends, end: end as 0 | 1, alongX }])
    })
  }

  const half = WALL_THICKNESS / 2
  for (const meeting of junctions.values()) {
    const x = meeting.filter((m) => m.alongX)
    const z = meeting.filter((m) => !m.alongX)
    if (!x.length || !z.length) continue
    const [through, butting] = z.length > x.length ? [z, x] : [x, z]
    if (through.length === 1) through[0].ends[through[0].end] = half
    for (const m of butting) m.ends[m.end] = -half
  }
  return result
}

/** Colour per BoxGeometry face (+x, -x, +y, -y, +z, -z) of a mesh turned by wallRotationY. */
export function faceColors(paint: Record<Side, WallColor>): WallColor[] {
  return ['chalk', 'chalk', 'chalk', 'chalk', paint.right, paint.left]
}

/** The boxes of one wall as it stands right now. */
export const boxesFor = (wall: Wall, openings: readonly Opening[], cutHeight: number, ends: EndExtensions) =>
  wallBoxes(wallLength(wall), openings, cutHeight, ends)
