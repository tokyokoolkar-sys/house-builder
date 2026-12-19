// A wall as boxes: around its openings' holes, and joined cleanly to its neighbours.
import { DEFAULT_FINISH } from '../../core/finishes'
import { openingShape, shapeOutline } from '../../core/openingShape'
import type { Id, Opening, OpeningSpec, Side, Vec2, Wall, WallFinish } from '../../core/types'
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
  /**
   * v16: a piece over a shaped opening's curve: its bottom at `from` and at `to`, a straight line between (SPEC v16
   * rule 6). `bottom` is then the lower of the two.
   */
  bottomAt?: [atFrom: number, atTo: number]
  /** v16: a piece under a round opening's lower half: its top at `from` and at `to`; `top` is then the higher */
  topAt?: [atFrom: number, atTo: number]
}

/** One station across a shaped opening: x from its centre, and the hole's bottom and top there, from its sill. */
export interface OutlineStation {
  x: number
  low: number
  high: number
}

/** Station x's closer than this are one: the two halves of a circle reach the same x by different sums. */
const SAME_X = 1e-9

/**
 * Where the hole's outline is sampled across the opening, left to right: every x the outline has a point at, with
 * the hole's span there. Between two stations the outline's edges are straight, so pieces cut at these stations
 * follow it exactly.
 */
export function outlineStations(spec: OpeningSpec): OutlineStation[] {
  const outline = shapeOutline(spec)
  const xs: number[] = []
  for (const x of outline.map((p) => p.x).sort((p, q) => p - q)) if (!xs.length || x - xs[xs.length - 1] > SAME_X) xs.push(x)
  return xs.map((x) => {
    let low = Infinity
    let high = -Infinity
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length]
      const heights = Math.abs(p.x - x) <= SAME_X ? [p.z] : (p.x - x) * (q.x - x) < 0 ? [p.z + ((q.z - p.z) * (x - p.x)) / (q.x - p.x)] : []
      for (const z of heights) [low, high] = [Math.min(low, z), Math.max(high, z)]
    })
    return { x, low, high }
  })
}

/** A piece whose bottom or top slopes from `from` to `to`; the lines are dropped where they are level. */
function slopedBox(base: WallBox, from: number, to: number, b: [number, number], t: [number, number]): WallBox {
  const box: WallBox = { ...base, from, to, bottom: Math.min(...b), top: Math.max(...t) }
  delete box.bottomAt
  delete box.topAt
  if (Math.abs(b[0] - b[1]) > 1e-12) box.bottomAt = b
  if (Math.abs(t[0] - t[1]) > 1e-12) box.topAt = t
  return box
}

const lineOf = (box: WallBox, which: 'bottom' | 'top'): [number, number] =>
  (which === 'bottom' ? box.bottomAt : box.topAt) ?? [box[which], box[which]]

/**
 * A sloped piece cut at height `h`: what lies below it and what lies above. It is first cut across where its bottom
 * or top line crosses `h`, so that every part's corners clamped to one side of `h` still bound it exactly.
 */
function cutSloped(box: WallBox, h: number): [below: WallBox[], above: WallBox[]] {
  const b = lineOf(box, 'bottom')
  const t = lineOf(box, 'top')
  const fractions = [0, 1]
  for (const [p, q] of [b, t]) if ((p - h) * (q - h) < 0) fractions.push((h - p) / (q - p))
  fractions.sort((p, q) => p - q)
  const below: WallBox[] = []
  const above: WallBox[] = []
  const at = ([p, q]: [number, number], f: number) => p + (q - p) * f
  for (let i = 0; i + 1 < fractions.length; i++) {
    const [f0, f1] = [fractions[i], fractions[i + 1]]
    const from = box.from + (box.to - box.from) * f0
    const to = box.from + (box.to - box.from) * f1
    if (to - from <= TOLERANCE) continue
    const ends = (line: [number, number]): [number, number] => [at(line, f0), at(line, f1)]
    const [bb, tt] = [ends(b), ends(t)]
    const keep = (into: WallBox[], pick: (v: number) => number) => {
      const [b2, t2] = [bb.map(pick) as [number, number], tt.map(pick) as [number, number]]
      if (Math.max(t2[0] - b2[0], t2[1] - b2[1]) > TOLERANCE) into.push(slopedBox(box, from, to, b2, t2))
    }
    keep(below, (v) => Math.min(v, h))
    keep(above, (v) => Math.max(v, h))
  }
  return [below, above]
}

const isSloped = (box: WallBox) => box.bottomAt !== undefined || box.topAt !== undefined

/** How far a wall's mesh runs past its a and b ends; negative stops short. */
export type EndExtensions = [atA: number, atB: number]

/** the 1 mm of SPEC v16 rule 9 */
export const ON_END = 0.001

/**
 * A span edge within 1 mm of a wall end, on the end itself (SPEC v16 rule 9): a turn or a mirror rounds the wall's
 * points, which can leave an opening that ended at the corner a hair short, and a sliver of wall there would fill
 * the corner again.
 */
export const onEnd = (x: number, length: number): number => (Math.abs(x) <= ON_END ? 0 : Math.abs(x - length) <= ON_END ? length : x)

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
  // v16: a piece bordering a shaped opening's curve, held between the floor and the cut like any other.
  const addSloped = (from: number, to: number, b: [number, number], t: [number, number], bent: boolean, reveal: Partial<Record<RevealFace, Side>>) => {
    const base: WallBox = { from, to, bottom: 0, top: 0, overOpening: true }
    if (bent) base.bent = true
    if (Object.keys(reveal).length) base.reveal = reveal
    if (to - from <= TOLERANCE) return
    const [, overFloor] = cutSloped(slopedBox(base, from, to, b, t), floor)
    for (const piece of overFloor) boxes.push(...cutSloped(piece, cutHeight)[0])
  }

  for (const opening of [...openings].sort((p, q) => p.offset - q.offset)) {
    const { width, height, sill, offset, fill, depth } = opening
    // Held inside what is left of the wall, in case a hand-edited file overlaps.
    // v16: an edge within 1 mm of a wall end is on it, so a turned corner window leaves no sliver there.
    const holeStart = Math.min(end, Math.max(cursor, onEnd(offset - width / 2, length)))
    const holeEnd = Math.min(end, Math.max(holeStart, onEnd(offset + width / 2, length)))
    // A recess opens to the other face, which its reveals wear.
    const opensTo = depth === 'left' ? 'right' : depth === 'right' ? 'left' : null
    add(cursor, holeStart, 0, cutHeight, false, false, { ...carried, ...(opensTo ? { plus: opensTo } : {}) })
    const bent = bendsWithWall({ fill })
    if (openingShape(opening) === 'rect') {
      add(holeStart, holeEnd, 0, sill, true, bent, opensTo ? { top: opensTo } : {})
      add(holeStart, holeEnd, sill + height, cutHeight, true, bent, opensTo ? { bottom: opensTo } : {})
    } else {
      // v16 (SPEC rule 6): the pieces bordering the curve are cut at its stations, each following it between two.
      const stations = outlineStations(opening)
      const underCurve = stations.some(({ low }) => low > TOLERANCE)
      if (!underCurve) add(holeStart, holeEnd, 0, sill, true, bent, opensTo ? { top: opensTo } : {})
      for (let i = 0; i + 1 < stations.length; i++) {
        const [p, q] = [stations[i], stations[i + 1]]
        const [s0, s1] = [offset + p.x, offset + q.x]
        // Held to the hole's span, in case a hand-edited file overlaps.
        const from = Math.max(s0, holeStart)
        const to = Math.min(s1, holeEnd)
        if (to - from <= TOLERANCE) continue
        const line = (z0: number, z1: number): [number, number] => [
          sill + z0 + ((z1 - z0) * (from - s0)) / (s1 - s0),
          sill + z0 + ((z1 - z0) * (to - s0)) / (s1 - s0),
        ]
        if (underCurve) addSloped(from, to, [0, 0], line(p.low, q.low), bent, opensTo ? { top: opensTo } : {})
        addSloped(from, to, line(p.high, q.high), [cutHeight, cutHeight], bent, opensTo ? { bottom: opensTo } : {})
      }
    }
    carried = opensTo ? { minus: opensTo } : {}
    cursor = holeEnd
  }
  add(cursor, end, 0, cutHeight, false, false, carried)
  return splits.length ? boxes.flatMap((box) => splitBox(box, splits)) : boxes
}

/** The box cut at every height of `splits` that falls inside it; the same box when none does. */
function splitBox(box: WallBox, splits: readonly number[]): WallBox[] {
  const heights = [...new Set(splits)].filter((h) => h > box.bottom + TOLERANCE && h < box.top - TOLERANCE).sort((p, q) => p - q)
  if (isSloped(box)) {
    // v16: each part's corners clamped to its side of the band's top (SPEC v16 rule 6).
    let rest = [box]
    const pieces: WallBox[] = []
    for (const h of heights) {
      const cut = rest.map((piece) => cutSloped(piece, h))
      pieces.push(...cut.flatMap(([below]) => below))
      rest = cut.flatMap(([, above]) => above)
    }
    return [...pieces, ...rest]
  }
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

/** v42 (SPEC v42 P1): what a wall's ends and its top wear, on a piece of it ending at `top` metres. */
export interface WallSkin {
  ends: (top: number) => WallFinish
  top: (top: number) => WallFinish
}

/** v42 (SPEC v42 P1): its own paint on its ends and top; unpainted, what its `outside` face wears at that height. */
export const wallSkin = (wall: Wall, outside: Side): WallSkin => ({
  ends: (top) => wall.ends ?? finishesAt(wall, top)[outside],
  top: (top) => wall.top ?? finishesAt(wall, top)[outside],
})

/**
 * v42 (SPEC v42 P2): which faces of a box (see wallBoxes) are the wall's ends and top: its -x face where it starts at
 * the a end (its reach past it included), its +x face where it stops at the b end, its +y face where it reaches the top drawn.
 */
export function boxSkin(box: WallBox, length: number, [atA, atB]: EndExtensions, cutHeight: number): { minus: boolean; plus: boolean; top: boolean } {
  return { minus: box.from <= -atA + TOLERANCE, plus: box.to >= length + atB - TOLERANCE, top: box.top >= cutHeight - TOLERANCE }
}

/** The boxes of one wall as it stands right now. */
export const boxesFor = (wall: Wall, openings: readonly Opening[], cutHeight: number, ends: EndExtensions, floor = 0) =>
  wallBoxes(wallLength(wall), openings, cutHeight, ends, floor, bandSplits(wall))
