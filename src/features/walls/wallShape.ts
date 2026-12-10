// A wall as boxes: around its openings' holes, and joined cleanly to its neighbours.
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Id, Opening, Side, Vec2, Wall, WallFinish } from '../../core/types'
import { faceToward } from '../../core/wallFaces'
import { arcOf } from './arc'
import { pointKey, TOLERANCE } from './planar'
import { bendsWithWall, wallLength } from './wallMath'

/** The faces of a box round an opening's hole: +x and -x are its ends, top and bottom its sill and head (SPEC v12 rule 12). */
export type RevealFace = 'plus' | 'minus' | 'top' | 'bottom'

/** `from`/`to` are metres along the wall from a; `bottom`/`top` are heights. */
export interface WallBox {
  from: number
  to: number
  bottom: number
  top: number
  /** below a sill or above a head: a flat piece, even on a curved wall */
  overOpening?: boolean
  /** over an opening that bends with the wall (glass): an arc band like the rest, not a flat chord */
  bent?: boolean
  /** faces round an opening set Outside or Inside: each wears the finish of the side the recess opens to */
  reveal?: Partial<Record<RevealFace, Side>>
}

/** How far a wall's mesh runs past its a and b ends; negative stops short. */
export type EndExtensions = [atA: number, atB: number]

export function wallBoxes(
  length: number,
  openings: readonly Opening[],
  cutHeight: number,
  [atA, atB]: EndExtensions,
  /** where the stretch of height starts; a tall wall is drawn in several */
  floor = 0,
  /** heights a lower band ends at: every box that spans one is cut there, so each piece is wholly in or out of a band */
  splits: readonly number[] = [],
): WallBox[] {
  const boxes: WallBox[] = []
  const add = (
    from: number,
    to: number,
    bottom: number,
    top: number,
    overOpening = false,
    bent = false,
    reveal: Partial<Record<RevealFace, Side>> = {},
  ) => {
    const box: WallBox = { from, to, bottom: Math.max(floor, Math.min(bottom, cutHeight)), top: Math.min(top, cutHeight) }
    if (overOpening) box.overOpening = true
    if (bent) box.bent = true
    if (Object.keys(reveal).length) box.reveal = reveal
    if (box.to - box.from > TOLERANCE && box.top - box.bottom > TOLERANCE) boxes.push(box)
  }

  const end = length + atB
  // Not "-atA", which would be -0 for a flush end.
  let cursor = 0 - atA
  // The reveals of the box about to start at the cursor: the hole before it, when that one is set back.
  let carried: Partial<Record<RevealFace, Side>> = {}
  for (const { width, height, sill, offset, fill, depth } of [...openings].sort((p, q) => p.offset - q.offset)) {
    // Held inside what is left of the wall, in case a hand-edited file overlaps.
    const holeStart = Math.min(end, Math.max(cursor, offset - width / 2))
    const holeEnd = Math.min(end, Math.max(holeStart, offset + width / 2))
    // A recess opens to the other face, which its reveals wear.
    const opensTo = depth === 'left' ? 'right' : depth === 'right' ? 'left' : null
    add(cursor, holeStart, 0, cutHeight, false, false, { ...carried, ...(opensTo ? { plus: opensTo } : {}) })
    const bent = bendsWithWall({ fill })
    add(holeStart, holeEnd, 0, sill, true, bent, opensTo ? { top: opensTo } : {})
    add(holeStart, holeEnd, sill + height, cutHeight, true, bent, opensTo ? { bottom: opensTo } : {})
    carried = opensTo ? { minus: opensTo } : {}
    cursor = holeEnd
  }
  add(cursor, end, 0, cutHeight, false, false, carried)
  return splits.length ? boxes.flatMap((box) => splitBox(box, splits)) : boxes
}

/** The box cut at every height of `splits` that falls inside it; the same box when none does. */
function splitBox(box: WallBox, splits: readonly number[]): WallBox[] {
  const heights = [...new Set(splits)].filter((h) => h > box.bottom + TOLERANCE && h < box.top - TOLERANCE).sort((p, q) => p - q)
  const pieces: WallBox[] = []
  let bottom = box.bottom
  for (const top of [...heights, box.top]) {
    pieces.push({ ...box, bottom, top })
    bottom = top
  }
  return pieces
}

/** Where a wall's lower bands end, from its own floor: the heights its boxes are cut at. */
export const bandSplits = (wall: Wall): number[] =>
  [wall.band?.left?.height, wall.band?.right?.height].filter((h): h is number => h !== undefined)

/** What each side of the wall shows in the stretch of height ending at `top`: its band's finish up to the band's top. */
export function finishesAt(wall: Wall, top: number): Record<Side, WallFinish> {
  const side = (which: Side) => {
    const band = wall.band?.[which]
    return band && top <= band.height + TOLERANCE ? band.finish : wall.finish[which]
  }
  return { left: side('left'), right: side('right') }
}

/** One wall end at a junction. */
export interface Member {
  wall: Wall
  /** 0 at a, 1 at b */
  end: 0 | 1
}

/**
 * Walls that stand at one height, as if of one level: a tall wall joins the walls beside it
 * there, whichever level it belongs to.
 */
export const asOneLevel = (walls: readonly Wall[]): Wall[] => walls.map((wall) => ({ ...wall, levelId: '' }))

/** The wall ends that share each point of one level: stacked walls of two levels never meet. */
export function junctionsOf(walls: readonly Wall[]): Member[][] {
  const junctions = new Map<string, Member[]>()
  for (const wall of walls) {
    ;[wall.a, wall.b].forEach((point, end) => {
      const key = `${wall.levelId}@${pointKey(point)}`
      junctions.set(key, [...(junctions.get(key) ?? []), { wall, end: end as 0 | 1 }])
    })
  }
  return [...junctions.values()]
}

export const alongX = ({ a, b }: Wall) => Math.abs(b.z - a.z) < TOLERANCE

/** A v1 wall: straight and axis-aligned. */
export const isSquare = (wall: Wall) => !arcOf(wall) && (alongX(wall) || Math.abs(wall.b.x - wall.a.x) < TOLERANCE)

/** The direction straight on past this end of the wall, away from its body. */
function away({ wall, end }: Member): Vec2 {
  const [from, to] = end === 0 ? [wall.b, wall.a] : [wall.a, wall.b]
  const length = Math.hypot(to.x - from.x, to.z - from.z) || 1
  return { x: (to.x - from.x) / length, z: (to.z - from.z) / length }
}

/**
 * Walls are centred on their segment, so a corner would leave a notch and two
 * overlapping walls would flicker. Where only axis-aligned walls meet, one
 * direction runs through (reaching over the corner if it ends there) and the
 * other butts against it. Junctions with a slanted or curved wall are joins.ts's
 * business and are left flush here.
 */
export function wallEnds(walls: readonly Wall[]): Map<Id, EndExtensions> {
  const result = new Map<Id, EndExtensions>(walls.map((wall) => [wall.id, [0, 0]]))
  for (const meeting of junctionsOf(walls)) {
    if (!meeting.every((m) => isSquare(m.wall))) continue
    const x = meeting.filter((m) => alongX(m.wall))
    const z = meeting.filter((m) => !alongX(m.wall))
    if (!x.length || !z.length) continue
    const [through, butting] = z.length > x.length ? [z, x] : [x, z]
    // v12: walls differ in thickness and may sit off their line, so each reach is the face that lies that way.
    if (through.length === 1) {
      const past = away(through[0])
      result.get(through[0].wall.id)![through[0].end] = Math.max(...butting.map((m) => faceToward(m.wall, past)))
    }
    for (const m of butting) {
      const into = away(m)
      result.get(m.wall.id)![m.end] = -Math.max(...through.map((t) => faceToward(t.wall, { x: -into.x, z: -into.z })))
    }
  }
  return result
}

/** Finish per BoxGeometry face (+x, -x, +y, -y, +z, -z) of a mesh turned by wallRotationY; ends and top are chalk. */
export function faceFinishes(finish: Record<Side, WallFinish>): WallFinish[] {
  const end = DEFAULT_FINISH.wall()
  return [end, end, end, end, finish.right, finish.left]
}

/** The boxes of one wall as it stands right now. */
export const boxesFor = (wall: Wall, openings: readonly Opening[], cutHeight: number, ends: EndExtensions, floor = 0) =>
  wallBoxes(wallLength(wall), openings, cutHeight, ends, floor, bandSplits(wall))
