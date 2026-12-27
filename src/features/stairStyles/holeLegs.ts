// v55 (SPEC v55 rules 16, 17 and 19): the railing round a hole, round a drawn opening and on its own as legs and joints: along
// its runs, on the floor beside the edge, with a joint at every corner and end. Where it comes to a stair's own post it ends in
// that and has none there itself. And the boards over the slab's cut edge under it.
import { RAILING_CORNER_TURN, SLAB_THICKNESS } from '../../core/constants'
import { runPieces, type Run } from '../voids/railing'
import { POST_ROUND } from './forms'
import { mitre, plateAt, wallAhead, beside, endView, lengthOf, type End, type Joint, type Leg, type Railing, type WallBody } from './legs'
import { between, dot, place, plus, rightOf, wayTo, type P2, type Part } from './parts'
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
/** a straight in place of a few points may turn from the line by this much and stray from it by that: a curve is drawn in steps of 3 degrees */
const STRAIGHT = 0.02
const STRAY = 1e-3
/** a railing upstairs comes to a stair's post from this far, on plan */
const TO_POST = 0.17
/** how far a wall across a run's end may be, before and past it: a drawn opening's edge may run on to a wall's middle */
const WALL_BACK = 0.3
const WALL_ON = 0.12

const angleOf = (one: P2, two: P2) => Math.acos(Math.min(1, Math.max(-1, dot(one, two))))
const turnAt = (a: P2, b: P2, c: P2) => angleOf(wayTo(a, b), wayTo(b, c))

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
  let kept = closed ? -1 : 0
  /** Whether a straight from the last point kept to the next one will do for those between: a wide curve turns ever so slightly at each. */
  const passes = (i: number) => {
    const [from, first, next] = [points[(kept + count) % count], points[kept + 1], points[(i + 1) % count]]
    if (angleOf(wayTo(from, first), wayTo(points[i], next)) >= STRAIGHT) return false
    const across = rightOf(wayTo(from, next))
    return points.slice(kept + 1, i + 1).every((p) => Math.abs(dot({ x: p.x - from.x, z: p.z - from.z }, across)) < STRAY)
  }
  points.forEach((p, i) => {
    const inner = closed || (i > 0 && i < count - 1)
    const turn = inner ? turnAt(points[(i + count - 1) % count], p, points[(i + 1) % count]) : Infinity
    if (inner && count - (i - out.points.length) > 3 && passes(i)) return
    kept = i
    out.points.push(p)
    out.smooth.push(inner && (smooth[i] || turn <= RAILING_CORNER_TURN))
  })
  return out
}

/** Nodes nearer to each other than `near` at a corner or an end as one point: two posts would stand in one another there. */
function joined(track: Track, near: number): Track {
  const { points, smooth, closed } = track
  const groups: { points: P2[]; sharp: boolean; end: P2 | null }[] = []
  points.forEach((p, i) => {
    const end = !closed && (i === 0 || i === points.length - 1) ? p : null
    const last = groups.at(-1)
    if (last && between(last.points[0], p) < near && (last.sharp || !smooth[i])) {
      last.points.push(p)
      last.sharp ||= !smooth[i]
      last.end ??= end
    } else groups.push({ points: [p], sharp: !smooth[i], end })
  })
  const [first, last] = [groups[0], groups[groups.length - 1]]
  if (closed && groups.length > 3 && (first.sharp || last.sharp) && between(first.points[0], last.points[0]) < near) first.points.push(...groups.pop()!.points)
  if (groups.length === points.length || groups.length < 2) return track
  const middle = (some: readonly P2[]) => ({ x: some.reduce((sum, { x }) => sum + x, 0) / some.length, z: some.reduce((sum, { z }) => sum + z, 0) / some.length })
  return tidied({ points: groups.map((group) => group.end ?? middle(group.points)), smooth: groups.map(({ sharp }) => !sharp), closed })
}

/** Where one comes up a stair onto the floor its hole is in: the middle of its last flight's head, the way up, half its width. */
export interface WayOut {
  at: P2
  along: P2
  half: number
  /** the style as it stands at that stair's sides */
  sizes: StyleSizes
}
/** a stair keeps this much free before its head (stairRules) */
const OUT = 0.6

/** Whether the floor beside a run of the hole's edge is the way out itself: the edge goes on past the head in line with the flight's side. */
function besideWay(a: P2, b: P2, way: 1 | -1 | 0, { at, along, half }: WayOut): boolean {
  const [one, two] = [a, b].map((p) => ({ x: p.x - at.x, z: p.z - at.z }))
  const across = rightOf(along)
  const [s, t] = [dot(one, across), dot(two, across)]
  if (Math.abs(Math.abs(s) - half) > 0.005 || Math.abs(s - t) > 0.005) return false
  const [from, to] = [Math.min(dot(one, along), dot(two, along)), Math.max(dot(one, along), dot(two, along))]
  return from > -0.01 && from < OUT && to - from > 0.01 && dot(rightOf(wayTo(a, b)), across) * way * s < 0
}

/** a run with less than this left between what it ends in is none */
const LEAST = 0.02

/**
 * The legs and joints along these tracks, their rail `height` over the floor at `floor`. `way`: which side of the lines the
 * floor lies on, 1 the right; 0 for a railing on its own line. Added to `railing`, a stair's when the hole is a stair's, whose
 * `wayOut` it leaves as wide as the stair does.
 */
export function addTracks(railing: Railing, tracks: readonly Track[], way: 1 | -1 | 0, floor: number, height: number, walls: readonly WallBody[], sizes: StyleSizes, wayOut?: WayOut): void {
  const room = sizes.post ? sizes.band / 2 : 0
  /** two corners nearer than this have one post, block or upright piece */
  const near = sizes.post?.size ?? sizes.wall ?? sizes.rail.width
  // Only a narrow stair's band is less than the railing takes of the floor beside its hole, in its post.
  const gives = wayOut !== undefined && wayOut.sizes.band < sizes.back + sizes.rail.width / 2 + (sizes.post ? POST_ROUND : 0)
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
  /** How far on, `dir`, a rail that ends at `tip` goes to end beside the stair's own in this post. */
  const onTo = (joint: Joint, tip: P2, dir: P2): number => {
    const { at } = endView(railing, joint.ends[0])
    return dot({ x: at.x - tip.x, z: at.z - tip.z }, dir)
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
      const dir = wayTo(line[end === 0 ? 1 : at - 1], line[at])
      const on = onTo(joint, line[at], dir)
      if (on < 0) joint.cover.push(line[at])
      line[at] = plus(line[at], dir, Math.max(on, -0.2))
      railing.legs[leg] = { ...own, line }
    }
    joint.ends.push({ leg, end })
  }

  for (const given of tracks) {
    const track = way === 0 ? joined(given, near) : given
    const count = track.points.length
    const slim = track.points.map((p, i) => gives && (track.closed || i < count - 1) && besideWay(p, track.points[(i + 1) % count], way, wayOut))
    const points = way === 0 ? track.points : beside(track.points, slim.map((it) => way * (it ? wayOut!.sizes.band / 2 : sizes.back)), track.closed)
    const corners = points.flatMap((_, i) => (track.smooth[i] || (!track.closed && (i === 0 || i === count - 1)) ? [] : [i]))
    // A ring starts at a corner; one without any (a round opening) anywhere.
    const start = track.closed ? (corners[0] ?? 0) : 0
    const order = track.closed ? Array.from({ length: count + 1 }, (_, k) => (start + k) % count) : points.map((_, i) => i)
    const runs: { line: P2[]; slim: boolean }[] = []
    let line: P2[] = []
    order.forEach((i, k) => {
      line.push(points[i])
      if (k === 0 || (k < order.length - 1 && track.smooth[i])) return
      runs.push({ line, slim: slim[order[k - 1]] })
      line = [points[i]]
    })
    if (runs.length === 0) continue
    // By joint along the track, a ring's last being its first again: the stair's post there.
    const posts = [runs[0].line[0], ...runs.map(({ line }) => line[line.length - 1])].map(postAt)
    const tip = (joint: number) => !track.closed && (joint === 0 || joint === runs.length)
    /**
     * Whether a run is too short to be one: both its ends in one post of the stair's, less than nothing left of it once they are
     * where that stands, or a corner and what is next to it in one another. What stands at its ends then covers it.
     */
    const none = ({ line }: { line: P2[] }, i: number): boolean => {
      const [from, to] = [posts[i], posts[i + 1]]
      if (from && from === to) return true
      const length = lengthOf(line)
      if (!from && !to) return runs.length > (track.closed ? 3 : 1) && length - (tip(i) || tip(i + 1) ? Math.min(room, length / 3) : 0) < near
      const n = line.length
      const first = from && tip(i) ? onTo(from, line[0], wayTo(line[1], line[0])) : 0
      const last = to && tip(i + 1) ? onTo(to, line[n - 1], wayTo(line[n - 2], line[n - 1])) : 0
      return length + Math.max(first, -0.2) + Math.max(last, -0.2) < LEAST
    }
    const own = { on: 'floor', stand: floor, owner: 'hole' } as const
    /** What stands where the last leg ended, or before the first: the stair's post there, and what it covers besides rails. */
    let post = posts[0]
    let cover: P2[] = []
    let arrived: number | null = null
    let firstLeg: number | null = null
    const opening = { cover, post }
    const join = (ends: End[]) => {
      if (!post) {
        railing.joints.push({ ...own, cover, kind: 'meet', ends })
        return
      }
      for (const { leg, end } of ends) share(post, leg, end, true)
      post.cover.push(...cover)
    }
    /** An end of the track, in a stair's post, on a wall or in the open. */
    const finish = (index: number, end: 0 | 1) => {
      const leg = railing.legs[index]
      if (post) {
        // Past a run it covers the rail comes to it as to a corner.
        share(post, index, end, cover.length > 0)
        post.cover.push(...cover)
        return
      }
      if (cover.length > 0) {
        railing.joints.push({ ...own, cover, kind: 'end', ends: [{ leg: index, end }] })
        return
      }
      const tip = end === 0 ? leg.line[0] : leg.line[leg.line.length - 1]
      const near = end === 0 ? leg.line[1] : leg.line[leg.line.length - 2]
      const out = wayTo(near, tip)
      const back = Math.min(WALL_BACK, between(near, tip) - 0.01)
      const hit = wallAhead(walls, plus(tip, out, -back), out, back + WALL_ON, floor + height - 0.02, plateAt(leg, sizes, floor + height, 0))
      const moved = hit ? plus(tip, out, hit.d - back) : plus(tip, out, -Math.min(room, between(near, tip) / 3))
      const moveTo = end === 0 ? [moved, ...leg.line.slice(1)] : [...leg.line.slice(0, -1), moved]
      railing.legs[index] = { ...leg, line: moveTo }
      railing.joints.push({ ...own, cover: [], kind: hit ? 'wall' : 'end', ends: [{ leg: index, end }], ...(hit ? { face: hit.face } : {}) })
    }
    for (const [i, run] of runs.entries()) {
      if (none(run, i)) {
        const [from, to] = [run.line[0], run.line[run.line.length - 1]]
        // Nobody fits between a corner's post and an end this near, so that post stays as it is.
        const open = !posts[i] && !posts[i + 1]
        cover.push(open && tip(i) ? to : from, open && tip(i + 1) ? from : to)
        post ??= posts[i + 1]
        continue
      }
      const leg = railing.legs.length
      railing.legs.push({ line: run.line, y: [floor + height, floor + height], on: { kind: 'floor', y: floor }, held: 'open', out: way === 1 ? -1 : 1, owner: 'hole', ...(run.slim ? { sizes: wayOut!.sizes } : {}) })
      if (arrived !== null) join([{ leg: arrived, end: 1 }, { leg, end: 0 }])
      else {
        firstLeg = leg
        if (track.closed) Object.assign(opening, { cover, post })
        else finish(leg, 0)
      }
      arrived = leg
      cover = []
      post = posts[i + 1]
    }
    if (arrived === null || firstLeg === null) {
      // All of it is in the stair's post.
      post?.cover.push(...cover)
      continue
    }
    if (!track.closed) finish(arrived, 1)
    else {
      cover = [...cover, ...opening.cover]
      post ??= opening.post
      join([{ leg: arrived, end: 1 }, { leg: firstLeg, end: 0 }])
    }
  }
}

/** the board over the slab's cut edge */
const BOARD = 0.02

/** The boards on the slab's cut edge under a railing, inside the hole: from the ceiling below up to the floor's top. */
export function edgeBoards(tracks: readonly Track[], way: 1 | -1, floor: number, lift: number): Part[] {
  return tracks.flatMap((track) => {
    const line = beside(track.points, track.points.map(() => (-way * BOARD) / 2), track.closed)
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
