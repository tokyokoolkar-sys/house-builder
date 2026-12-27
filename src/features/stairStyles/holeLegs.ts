// v55 (SPEC v55 rules 16, 17 and 19): the railing round a hole, round a drawn opening and on its own as legs and joints: along
// its runs, on the floor beside the edge, with a joint at every corner and end. Where it comes to a stair's own post it ends in
// that and has none there itself. And the boards over the slab's cut edge under it.
import { RAILING_CORNER_TURN, SLAB_THICKNESS } from '../../core/constants'
import { runPieces, type Run } from '../voids/railing'
import { mitre, wallAhead, beside, endView, lengthOf, type Joint, type Leg, type Railing, type WallBody } from './legs'
import { between, dot, place, plus, wayTo, type P2, type Part } from './parts'
import type { StyleSizes } from './sizes'

/** A line of runs that go on from one another. */
export interface Track {
  points: P2[]
  /** by point: the line bends there without a corner */
  smooth: boolean[]
  closed: boolean
}

/** ends this near each other are one point */
const SAME = 2e-3
/** a point where the line turns less than this is no point at all */
const STRAIGHT = 0.004
/** a railing upstairs comes to a stair's post from this far, on plan */
const TO_POST = 0.17
/** how far a wall across a run's end may be, before and past it: a drawn opening's edge may run on to a wall's middle */
const WALL_BACK = 0.3
const WALL_ON = 0.12

const turnAt = (a: P2, b: P2, c: P2) => Math.acos(Math.min(1, Math.max(-1, dot(wayTo(a, b), wayTo(b, c)))))

/** The runs as lines, each going on where the one before it ended. */
export function tracksOf(runs: readonly Run[]): Track[] {
  const tracks: Track[] = []
  for (const run of runs) {
    const pieces = runPieces(run)
    const points = [pieces[0][0], ...pieces.map((piece) => piece[1])]
    const inside = points.map((_, i) => i > 0 && i < points.length - 1)
    const last = tracks.at(-1)
    if (last && between(last.points[last.points.length - 1], points[0]) < SAME) {
      last.points.push(...points.slice(1))
      last.smooth.push(...inside.slice(1))
    } else tracks.push({ points, smooth: inside, closed: false })
  }
  // The last run may go on into the first: one line, or a ring when they are the same.
  const [first, last] = [tracks[0], tracks[tracks.length - 1]]
  if (first && between(last.points[last.points.length - 1], first.points[0]) < SAME) {
    if (first === last) {
      if (first.points.length > 3) {
        first.points.pop()
        first.smooth.pop()
        first.closed = true
      }
    } else {
      tracks.pop()
      first.points.unshift(...last.points.slice(0, -1))
      first.smooth.unshift(...last.smooth.slice(0, -1))
    }
  }
  return tracks.map(tidied)
}

/** A railing's own nodes as one line: a curve's many short pieces bend without corners. */
export function trackOfNodes(nodes: readonly P2[]): Track | null {
  const points = nodes.filter((p, i) => i === 0 || between(nodes[i - 1], p) > 1e-6)
  if (points.length < 2) return null
  const closed = points.length > 3 && between(points[0], points[points.length - 1]) < SAME
  if (closed) points.pop()
  return tidied({ points: [...points], smooth: points.map(() => false), closed })
}

/** Without the points in the middle of a straight, and with every slight turn marked smooth. */
function tidied({ points, smooth, closed }: Track): Track {
  const out: Track = { points: [], smooth: [], closed }
  const count = points.length
  points.forEach((p, i) => {
    const inner = closed || (i > 0 && i < count - 1)
    const turn = inner ? turnAt(points[(i + count - 1) % count], p, points[(i + 1) % count]) : Infinity
    if (turn < STRAIGHT && count - (i - out.points.length) > 3) return
    out.points.push(p)
    out.smooth.push(inner && (smooth[i] || turn <= RAILING_CORNER_TURN))
  })
  return out
}

/**
 * The legs and joints along these tracks, their rail `height` over the floor at `floor`. `way`: which side of the lines the
 * floor lies on, 1 the right; 0 for a railing on its own line. Added to `railing`, a stair's when the hole is a stair's.
 */
export function addTracks(railing: Railing, tracks: readonly Track[], way: 1 | -1 | 0, floor: number, height: number, walls: readonly WallBody[], sizes: StyleSizes): void {
  const room = sizes.post ? sizes.band / 2 : 0
  const stairs = railing.joints.filter(({ kind, owner }) => owner === 'stair' && kind !== 'wall')
  /** The stair's post a point of the line comes to: one tall enough to be in its way. */
  const postAt = (p: P2): Joint | undefined => {
    let best: Joint | undefined
    let near = TO_POST
    for (const joint of stairs) {
      const views = joint.ends.map((end) => endView(railing, end)).filter(({ leg }) => leg.owner === 'stair')
      if (views.every(({ leg }) => leg.held === 'wall') || Math.max(...views.map(({ y }) => y)) < floor - 0.15) continue
      const away = Math.min(...views.map(({ at }) => between(at, p)))
      if (away < near) [best, near] = [joint, away]
    }
    return best
  }
  /** Joins a leg's end to a stair's post, which is then the one post of both. */
  const share = (joint: Joint, leg: number, end: 0 | 1, corner: boolean) => {
    const [main] = joint.ends
    const stairLeg = railing.legs[main.leg]
    if (joint.kind === 'end' && !sizes.post) {
      // Without a post the stair's rail ends with its last step; the piece that joins the two needs room before that.
      const view = endView(railing, main)
      const back = Math.min(sizes.band / 2, lengthOf(stairLeg.line) / 3)
      const at = plus(view.at, view.into, back)
      const y = view.y + view.climb * back
      railing.legs[main.leg] = { ...stairLeg, line: main.end === 0 ? [at, stairLeg.line[1]] : [stairLeg.line[0], at], y: main.end === 0 ? [y, stairLeg.y[1]] : [stairLeg.y[0], y] }
    }
    joint.kind = 'meet'
    joint.floor = floor
    if (!corner) {
      // The rail ends beside the stair's own, and the post closes what is left up to the end of the hole's edge.
      const own = railing.legs[leg]
      const line = [...own.line]
      const at = end === 0 ? 0 : line.length - 1
      const to = endView(railing, main).at
      const dir = wayTo(line[end === 0 ? 1 : at - 1], line[at])
      const on = dot({ x: to.x - line[at].x, z: to.z - line[at].z }, dir)
      if (on < 0) joint.cover.push(line[at])
      line[at] = plus(line[at], dir, Math.max(on, -0.2))
      railing.legs[leg] = { ...own, line }
    }
    joint.ends.push({ leg, end })
  }

  for (const track of tracks) {
    const points = way === 0 ? track.points : beside(track.points, way * sizes.back, track.closed)
    const count = points.length
    const corners = points.flatMap((_, i) => (track.smooth[i] || (!track.closed && (i === 0 || i === count - 1)) ? [] : [i]))
    // A ring starts at a corner; one without any (a round opening) anywhere.
    const start = track.closed ? (corners[0] ?? 0) : 0
    const order = track.closed ? Array.from({ length: count + 1 }, (_, k) => (start + k) % count) : points.map((_, i) => i)
    const first = railing.legs.length
    let line: P2[] = []
    order.forEach((i, k) => {
      line.push(points[i])
      if (k === 0 || (k < order.length - 1 && track.smooth[i])) return
      railing.legs.push({ line, y: [floor + height, floor + height], on: { kind: 'floor', y: floor }, held: 'open', out: way === 1 ? -1 : 1, owner: 'hole' })
      line = [points[i]]
    })
    const count2 = railing.legs.length - first
    if (count2 === 0) continue
    const own = { on: 'floor', stand: floor, cover: [], owner: 'hole' } as const
    const meet = (one: number, two: number) => {
      const at = railing.legs[two].line[0]
      const post = postAt(at)
      if (post) {
        share(post, one, 1, true)
        share(post, two, 0, true)
      } else railing.joints.push({ ...own, cover: [], kind: 'meet', ends: [{ leg: one, end: 1 }, { leg: two, end: 0 }] })
    }
    for (let k = 1; k < count2; k++) meet(first + k - 1, first + k)
    if (track.closed) {
      meet(first + count2 - 1, first)
      continue
    }
    for (const end of [0, 1] as const) {
      const index = end === 0 ? first : first + count2 - 1
      const leg = railing.legs[index]
      const tip = end === 0 ? leg.line[0] : leg.line[leg.line.length - 1]
      const post = postAt(tip)
      if (post) {
        share(post, index, end, false)
        continue
      }
      const near = end === 0 ? leg.line[1] : leg.line[leg.line.length - 2]
      const out = wayTo(near, tip)
      const back = Math.min(WALL_BACK, between(near, tip) - 0.01)
      const hit = wallAhead(walls, plus(tip, out, -back), out, back + WALL_ON, floor + height - 0.02)
      const moved = hit ? plus(tip, out, hit.d - back) : plus(tip, out, -Math.min(room, between(near, tip) / 3))
      const moveTo = end === 0 ? [moved, ...leg.line.slice(1)] : [...leg.line.slice(0, -1), moved]
      railing.legs[index] = { ...leg, line: moveTo }
      railing.joints.push({ ...own, cover: [], kind: hit ? 'wall' : 'end', ends: [{ leg: index, end }], ...(hit ? { face: hit.face } : {}) })
    }
  }
}

/** the board over the slab's cut edge */
const BOARD = 0.02

/** The boards on the slab's cut edge under a railing, inside the hole: from the ceiling below up to the floor's top. */
export function edgeBoards(tracks: readonly Track[], way: 1 | -1, floor: number, lift: number): Part[] {
  return tracks.flatMap((track) => {
    const line = beside(track.points, (-way * BOARD) / 2, track.closed)
    const count = line.length
    const legs: Pick<Leg, 'line'>[] = []
    for (let i = 0; i < (track.closed ? count : count - 1); i++) legs.push({ line: [line[i], line[(i + 1) % count]] })
    return legs.map(({ line: [a, b] }, i): Part => {
      const dir = wayTo(a, b)
      const back = { x: -dir.x, z: -dir.z }
      const before = i > 0 || track.closed ? wayTo(a, line[(i + count - 1) % count]) : null
      const after = i < legs.length - 1 || track.closed ? wayTo(b, line[(i + 2) % count]) : null
      return {
        kind: 'slab',
        of: 'frame',
        at: place(a, floor - SLAB_THICKNESS, dir),
        length: between(a, b),
        foot: [0, 0],
        head: [SLAB_THICKNESS + lift, SLAB_THICKNESS + lift],
        thick: BOARD,
        skew: [before ? mitre(dir, dir, before) : 0, after ? mitre(dir, back, after) : 0],
        from: 0,
      }
    })
  })
}
