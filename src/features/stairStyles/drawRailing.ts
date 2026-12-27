// v55 (SPEC v55 rules 17 to 20): a railing's legs and joints as parts, in each of the four styles. One drawer for a stair's
// handrails, the railing round a hole or an opening, and a railing of its own.
import type { P2, Part, Place } from './parts'
import { along as pointAlong, endView, flightLength, lengthOf, mitre, nosingAt, sizesAlong, stepAt, type Leg, type Railing } from './legs'
import { formOf, startOf, wider, type Form, type Spot, type Start } from './forms'
import { between, dot, place, plus, rightOf, wayTo } from './parts'
import { boxedFor, flightDeep, LANDING_DEEP, landingLow, WALL_PLATE, type StyleSizes } from './sizes'

/** no two bars, nor a bar and a post, leave as much as this between them (rule 19) */
const GAP = 0.0985
/** a curved leg has a post at least every this many metres (as voids/railing POST_GAP_MAX) */
const CURVE_POST = 1.2
/** Steel and wood: the flat bar under the handrail, and the one a level railing's bars stand on */
const FLAT = { width: 0.04, height: 0.008 }
const LOW_BAR = { width: 0.03, height: 0.012, up: 0.07 }
/** White classic: the board a level railing's bars stand on */
const SHOE = { width: 0.07, height: 0.03 }
/** a pane's widest, and the 10 mm between two in one line */
const PANE_MOST = 1.3
const PANE_GAP = 0.01
/** how deep a pane without clamps stands in the board under it */
const SUNK = 0.006
const CLAMP = { radius: 0.022, high: 0.12 }
/** the brackets of a rail on a wall */
const BRACKET = { radius: 0.007, plate: 0.024, drop: 0.045 }

export type Sizes = (owner: 'stair' | 'hole') => StyleSizes
export interface Drawn {
  stair: Part[]
  hole: Part[]
}

/** The rail's top `d` metres along a leg. */
const railTop = (leg: Leg, d: number) => leg.y[0] + ((leg.y[1] - leg.y[0]) * d) / lengthOf(leg.line)

/** What a bar stands on there. */
const standsOn = ({ on }: Leg, d: number) => (on.kind === 'steps' ? stepAt(on.flight, on.from + d) : on.y)

const upright = (spot: Spot, y0: number, y1: number, more: { of: 'wood' | 'frame'; bevel?: number; thin?: true }): Part => ({
  kind: 'box',
  at: place(spot.middle, (y0 + y1) / 2, spot.dir),
  size: [spot.half[0] * 2, y1 - y0, spot.half[1] * 2],
  ...more,
})

/** A post: its foot on what it stands on (or on the floor it passes), its body, cap and low point. */
function postParts(spot: Spot, foot: number, floor: number, top: number, { post }: StyleSizes): Part[] {
  const { foot: out, footHeight, cap, capHeight, point } = post!
  const parts = [upright(spot, foot, top, { of: 'frame', bevel: 0.003 })]
  if (out > 0) parts.push(upright(wider(spot, out), floor, floor + footHeight, { of: 'frame', ...(cap ? { bevel: 0.003 } : {}) }))
  if (cap) {
    const lid = wider(spot, cap)
    parts.push(upright(lid, top, top + capHeight, { of: 'frame', bevel: 0.003 }))
    parts.push({ kind: 'point', of: 'frame', at: place(spot.middle, top + capHeight, spot.dir), size: [(lid.half[0] - 0.004) * 2, point, (lid.half[1] - 0.004) * 2] })
  }
  return parts
}

/** Where bars stand between two posts on level ground: their middles, evenly apart. */
export function levelBars(from: number, to: number, size: number): number[] {
  const clear = to - from
  const count = Math.max(0, Math.ceil((clear - GAP) / (size + GAP) - 1e-9))
  const gap = (clear - count * size) / (count + 1)
  return Array.from({ length: count }, (_, i) => from + gap * (i + 1) + size * (i + 0.5))
}

/**
 * Where bars stand on a flight between `from` and `to`, metres along it: the same places on every step, so that none stands
 * across a step's front; as many to a step as leave no gap, two for White classic up to a going of 0.28.
 */
export function stepBars(flight: { going: number }, from: number, to: number, size: number, pitch: number): number[] {
  const { going } = flight
  const least = Math.max(1, Math.ceil(going / pitch - 1e-9))
  let places: number[] = []
  for (let each = least; each <= least + 4; each++) {
    places = []
    for (let k = Math.floor((from / going) * each); k <= Math.ceil((to / going) * each); k++) {
      const x = ((k + 0.5) * going) / each
      if (x - size / 2 >= from + 0.006 && x + size / 2 <= to - 0.006) places.push(x)
    }
    const edges = [from, ...places.flatMap((x) => [x - size / 2, x + size / 2]), to]
    let widest = 0
    for (let i = 0; i < edges.length; i += 2) widest = Math.max(widest, edges[i + 1] - edges[i])
    if (widest < 0.0999) return places
  }
  return places
}

/** The straight pieces of a leg from `from` to `to` metres along it, each with the cuts at its two ends. */
interface Piece {
  at: P2
  dir: P2
  /** metres along the leg */
  from: number
  length: number
  skew: [number, number]
}
function piecesOf(line: readonly P2[], from: number, to: number, first: number, last: number): Piece[] {
  const pieces: Piece[] = []
  let done = 0
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const length = between(a, b)
    const dir = wayTo(a, b)
    const [s, t] = [Math.max(from, i === 1 ? from : done), Math.min(to, i === line.length - 1 ? to : done + length)]
    if (t - s > 1e-6) {
      const back = { x: -dir.x, z: -dir.z }
      const atStart = i > 1 && s <= done + 1e-9 ? mitre(dir, dir, wayTo(a, line[i - 2])) : first
      const atEnd = i < line.length - 1 && t >= done + length - 1e-9 ? mitre(dir, back, wayTo(b, line[i + 1])) : last
      pieces.push({ at: plus(a, dir, s - done), dir, from: s, length: t - s, skew: [atStart, atEnd] })
    }
    done += length
  }
  return pieces
}

/**
 * How much thicker than on the level a sloped rail is, measured straight down. A post hides the end of one as thick as a level
 * one. Without posts the two run into each other, so they are as thick measured that way.
 */
const steepOf = (leg: Leg, { post }: StyleSizes) => (post && leg.held === 'open' ? Math.hypot(1, (leg.y[1] - leg.y[0]) / lengthOf(leg.line)) : 1)

/** The handrail of a leg, and the flat bar under it. */
function railParts(leg: Leg, starts: readonly [Start, Start], sizes: StyleSizes): Part[] {
  const length = lengthOf(leg.line)
  const climb = (leg.y[1] - leg.y[0]) / length
  const steep = steepOf(leg, sizes)
  const section = { ...sizes.rail, height: sizes.rail.height * steep }
  return piecesOf(leg.line, starts[0].rail, length - starts[1].rail, starts[0].skew, starts[1].skew).flatMap(({ at, dir, from, length: run, skew }): Part[] => {
    const rail: Part = { kind: 'rail', of: 'wood', thin: true, at: place(at, railTop(leg, from), dir), length: run, climb, section, skew, from }
    if (!sizes.bar?.round || leg.held === 'wall') return [rail]
    const width = Math.min(FLAT.width, sizes.rail.width - 0.004)
    const flat: Part = { ...rail, of: 'frame', at: place(at, railTop(leg, from) - section.height, dir), section: { width, height: FLAT.height * steep, top: 0, bottom: 0 } }
    return [rail, flat]
  })
}

/** A board along level ground between two posts. */
function lowBoard(leg: Leg, starts: readonly [Start, Start], y: number, { width, height }: { width: number; height: number }, thin: boolean): Part[] {
  const length = lengthOf(leg.line)
  return piecesOf(leg.line, starts[0].fill, length - starts[1].fill, starts[0].fillSkew, starts[1].fillSkew).map(
    ({ at, dir, from, length: run, skew }): Part => ({ kind: 'slab', of: 'frame', ...(thin ? { thin: true } : {}), at: place(at, y, dir), length: run, foot: [0, 0], head: [height, height], thick: width, skew, from }),
  )
}

/** The bars of a leg, and round a curve its posts between. `taken`: the posts of a stair that stand in a hole's railing. */
function barParts(leg: Leg, starts: readonly [Start, Start], sizes: StyleSizes, taken: readonly Spot[]): Part[] {
  const { size, round, pitch } = sizes.bar!
  const { on, line } = leg
  const length = lengthOf(line)
  const [from, to] = [starts[0].fill, length - starts[1].fill]
  const climb = (leg.y[1] - leg.y[0]) / length
  const steep = Math.hypot(1, climb)
  const under = (sizes.rail.height + (round ? FLAT.height : 0)) * steep
  const parts: Part[] = []
  let places: number[]
  let lift = 0
  if (on.kind === 'steps') {
    places = stepBars(on.flight, on.from + from, on.from + to, size, pitch).map((x) => x - on.from)
  } else {
    const wanted = round ? LOW_BAR : SHOE
    const board = { ...wanted, width: Math.min(wanted.width, sizes.band) }
    lift = round ? LOW_BAR.up : 0
    parts.push(...lowBoard(leg, starts, on.y + lift, board, round))
    // Round a curve a post stands every so often, for nothing else holds the rail there.
    const bays = line.length > 2 ? Math.max(1, Math.ceil(length / CURVE_POST - 1e-9)) : 1
    const stands = Array.from({ length: bays - 1 }, (_, i) => (length * (i + 1)) / bays)
    const half = sizes.post!.size / 2
    for (const d of stands) {
      const { at, dir } = pointAlong(line, d)
      parts.push(...postParts({ middle: at, dir, half: [half, half] }, on.y, on.y, railTop(leg, d) + 0.025, sizes))
    }
    const edges = [from, ...stands.flatMap((d) => [d - half, d + half]), to]
    places = []
    for (let i = 0; i < edges.length; i += 2) places.push(...levelBars(edges[i], edges[i + 1], size))
  }
  for (const d of places) {
    const { at, dir } = pointAlong(line, d)
    if (taken.some((spot) => Math.abs(dot({ x: at.x - spot.middle.x, z: at.z - spot.middle.z }, spot.dir)) < spot.half[0] + size / 2 && Math.abs(dot({ x: at.x - spot.middle.x, z: at.z - spot.middle.z }, rightOf(spot.dir))) < spot.half[1] + size / 2)) continue
    // Into the rail on its lower side, and up to its underside on the higher one.
    const [y0, y1] = [standsOn(leg, d) + lift, railTop(leg, d) - under + 0.006 + (Math.abs(climb) * size) / 2]
    const middle = place(at, (y0 + y1) / 2, dir)
    parts.push(round ? { kind: 'round', of: 'frame', thin: true, at: middle, radius: size / 2, length: y1 - y0, axis: 'up' } : { kind: 'box', of: 'frame', thin: true, at: middle, size: [size, y1 - y0, size] })
  }
  return parts
}

/** How low what hangs beside a leg goes: the floor, a landing's underside, or the flight's. */
function lowest({ on }: Leg, thick: number, d: number): number {
  if (on.kind === 'floor') return on.y
  if (on.kind === 'landing') return on.y - LANDING_DEEP
  const { flight, from } = on
  // Past the flight's ends it goes on level, as the landing or the floor there does.
  const low = nosingAt(flight, Math.min(flightLength(flight), Math.max(0, from + d))) - flightDeep(flight.rise, thick)
  // The first flight stands on the floor; one from a landing goes on down past the landing's top.
  return flight.bottom === 0 ? Math.max(0, low) : low
}

/** Where a plaster wall ends below, over a piece of its leg from `a` to `b`: with the body beside it, on the floor where that is a box. */
function wallFoot(leg: Leg, thick: number, a: number, b: number): [number, number] {
  const { on } = leg
  if (on.kind === 'landing') return [landingLow(on.y), landingLow(on.y)]
  if (on.kind === 'steps' && on.from + (a + b) / 2 < boxedFor(on.flight, thick)) return [0, 0]
  return [lowest(leg, thick, a), lowest(leg, thick, b)]
}

/** Glass: the panes of a leg and what holds them. */
function paneParts(leg: Leg, starts: readonly [Start, Start], sizes: StyleSizes): Part[] {
  const { on, line, out, pane: own = {} } = leg
  if (own === 'none') return []
  const length = lengthOf(line)
  const curved = line.length > 2
  const parts: Part[] = []
  // On the floor's clamps, in the board, or hanging down beside the steps or the landing.
  const lowEdge = (d: number) => {
    if (on.kind === 'floor') return on.y + 0.05
    if (on.kind === 'landing' && own.sunk) return on.y - SUNK
    return Math.max(lowest(leg, sizes.thick, d) + 0.01, on.kind === 'steps' && on.flight.bottom === 0 ? 0.015 : -Infinity)
  }
  // Up into the handrail, which has a groove for it.
  const highEdge = (d: number) => railTop(leg, d) - sizes.rail.height + 0.01
  const floorClamps = (places: readonly number[]) => {
    for (const d of places) {
      const { at, dir } = pointAlong(line, d)
      parts.push({ kind: 'round', of: 'steel', thin: true, at: place(at, on.kind === 'floor' ? on.y + CLAMP.high / 2 : 0, dir), radius: CLAMP.radius, length: CLAMP.high, axis: 'up' })
    }
  }
  /** a pair one over the other, through the pane into the side of the step or landing behind it */
  const sideClamps = (d: number, y: number) => {
    const { at, dir } = pointAlong(line, d)
    const right = rightOf(dir)
    // From just outside the pane to just inside the side, whose face is the inner edge of the band.
    const [outer, inner] = [sizes.pane! / 2 + 0.007, sizes.band / 2 + 0.004]
    const middle = plus(at, right, ((outer - inner) / 2) * out)
    for (const lower of [0, 0.095]) parts.push({ kind: 'round', of: 'steel', thin: true, at: place(middle, y - lower, dir), radius: CLAMP.radius, length: outer + inner, axis: 'across' })
  }
  const pieces = piecesOf(line, own[0] ?? starts[0].fill, length - (own[1] ?? starts[1].fill), 0, 0)
  for (const piece of pieces) {
    // Round a curve every straight piece is a pane, a touch apart so that they do not cross on the inside.
    const [s, t] = curved ? [piece.from + 0.002, piece.from + piece.length - 0.002] : [piece.from, piece.from + piece.length]
    if (t - s < 0.03) continue
    const count = Math.max(1, Math.ceil((t - s + PANE_GAP) / (PANE_MOST + PANE_GAP) - 1e-9))
    const wide = (t - s - (count - 1) * PANE_GAP) / count
    for (let i = 0; i < count; i++) {
      const [a, b] = [s + i * (wide + PANE_GAP), s + i * (wide + PANE_GAP) + wide]
      const { at, dir } = pointAlong(line, a)
      const y = lowEdge(a)
      const pane = { at: place(at, y, dir), length: b - a, foot: [0, lowEdge(b) - y] as [number, number], head: [highEdge(a) - y, highEdge(b) - y] as [number, number], thick: sizes.pane! }
      parts.push({ kind: 'slab', of: 'glass', ...pane, skew: [0, 0], from: 0 })
      // The cut edges, without which the pane is not seen at all in a room; round a curve only where the glass ends, or every
      // one of its many pieces would show.
      parts.push({ kind: 'rim', of: 'edge', thin: true, ...pane, ends: curved ? [piece === pieces[0], piece === pieces[pieces.length - 1]] : [true, true] })
      if (on.kind === 'steps') {
        // Behind a step's front the side is as high as it gets, so there is room for two.
        const { flight, from } = on
        const places = Array.from({ length: flight.treads }, (_, k) => k * flight.going + 0.055 - from).filter((d) => d > a + 0.03 && d < b - 0.03)
        for (const d of new Set([places[0], places.at(-1)])) if (d !== undefined) sideClamps(d, stepAt(flight, from + d) - 0.075)
      } else if (!curved) {
        const inset = Math.min(0.2, wide / 4)
        const places = wide < 0.3 ? [(a + b) / 2] : [a + inset, b - inset]
        if (on.kind === 'floor') floorClamps(places)
        else if (!own.sunk) for (const d of places) sideClamps(d, on.y - 0.075)
      }
    }
  }
  if (curved && on.kind === 'floor') {
    const count = Math.max(2, Math.ceil(length / 0.6))
    floorClamps(Array.from({ length: count }, (_, i) => starts[0].fill + 0.08 + ((length - starts[0].fill - starts[1].fill - 0.16) * i) / (count - 1)))
  }
  return parts
}

/** Plaster: the wall under the handrail, down to the underside of what it stands beside. */
function wallParts(leg: Leg, starts: readonly [Start, Start], sizes: StyleSizes): Part[] {
  const { on, line } = leg
  const length = lengthOf(line)
  const parts: Part[] = []
  // Into the wooden top, so that no line of light shows between them.
  const high = (d: number) => railTop(leg, d) - sizes.rail.height + 0.004
  for (const piece of piecesOf(line, starts[0].fill, length - starts[1].fill, starts[0].fillSkew, starts[1].fillSkew)) {
    const [start, end] = [piece.from, piece.from + piece.length]
    // Where the flight's underside bends the wall's does, or the two lie a few millimetres apart: at both its ends, and where it
    // leaves the floor.
    const bends = on.kind === 'steps' ? [0, boxedFor(on.flight, sizes.thick), flightLength(on.flight)].map((x) => x - on.from) : []
    const cuts = [start, ...bends.filter((d) => d > start + 1e-6 && d < end - 1e-6).sort((a, b) => a - b), end]
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]]
      const [y, low] = wallFoot(leg, sizes.thick, a, b)
      parts.push({
        kind: 'slab',
        of: 'frame',
        at: place(plus(piece.at, piece.dir, a - piece.from), y, piece.dir),
        length: b - a,
        foot: [0, low - y],
        head: [high(a) - y, high(b) - y],
        thick: sizes.wall!,
        skew: [i === 1 ? piece.skew[0] : 0, i === cuts.length - 1 ? piece.skew[1] : 0],
        from: a,
      })
    }
  }
  return parts
}

/** The brackets of a rail held on a wall: an arm down from the rail and across to the wall, with a round plate there. */
function bracketParts(leg: Leg, sizes: StyleSizes): Part[] {
  return (leg.brackets ?? []).flatMap(({ d, reach }): Part[] => {
    const { at, dir } = pointAlong(leg.line, d)
    const right = rightOf(dir)
    const under = railTop(leg, d) - sizes.rail.height
    const low = under - BRACKET.drop
    const steel = { of: 'steel', thin: true } as const
    return [
      { kind: 'round', ...steel, at: place(at, (low - BRACKET.radius + under + 0.008) / 2, dir), radius: BRACKET.radius, length: under + 0.008 - low + BRACKET.radius, axis: 'up' },
      { kind: 'round', ...steel, at: place(plus(at, right, (leg.out * reach) / 2), low, dir), radius: BRACKET.radius, length: reach, axis: 'across' },
      { kind: 'round', ...steel, at: place(plus(at, right, leg.out * (reach - 0.004)), low, dir), radius: BRACKET.plate, length: 0.008, axis: 'across' },
    ]
  })
}

/** What stands at a joint. */
function jointParts(railing: Railing, index: number, form: Form, all: Sizes): Part[] {
  const joint = railing.joints[index]
  const sizes = all(joint.owner)
  const guest = all('hole').rail.width
  switch (form.form) {
    case 'post':
      return postParts(form.spot, form.foot, joint.floor ?? form.foot, form.top, sizes)
    case 'upright': {
      const lid = { of: 'wood', thin: true, bevel: 0.008 } as const
      const views = joint.ends.map((end) => ({ ...endView(railing, end), half: railing.legs[end.leg].owner === joint.owner ? sizes.rail.width / 2 : guest / 2 }))
      const low = views.reduce((a, b) => (b.y < a.y ? b : a))
      const own: Spot = { middle: low.at, dir: form.spot.dir, half: [low.half, low.half] }
      // Over one point: one piece. Else the higher rail's end goes across to over the lower one, and down to it.
      if (own.half[0] > form.spot.half[0] - 0.002 && own.half[1] > form.spot.half[1] - 0.002) return [upright(form.spot, form.foot, form.top, lid)]
      return [upright(form.spot, form.top - sizes.rail.height, form.top, lid), upright(own, form.foot, form.top - sizes.rail.height + 0.004, lid)]
    }
    case 'return': {
      const { view, spot, top } = form
      const reach = (view.leg.brackets ?? [])[joint.ends[0].end === 0 ? 0 : (view.leg.brackets?.length ?? 1) - 1]?.reach
      const piece = upright(spot, top - sizes.rail.height, top, { of: 'wood', thin: true, bevel: 0.008 })
      if (reach === undefined) return [piece]
      const line = joint.ends[0].end === 0 ? view.into : { x: -view.into.x, z: -view.into.z }
      const toWall = { x: rightOf(line).x * view.leg.out, z: rightOf(line).z * view.leg.out }
      const start = plus(spot.middle, toWall, spot.half[1])
      if (reach - spot.half[1] < 0.002) return [piece]
      return [piece, { kind: 'rail', of: 'wood', thin: true, at: place(start, top, toWall), length: reach - spot.half[1], climb: 0, section: sizes.rail, skew: [0, 0], from: 0 }]
    }
    case 'block': {
      const lid = sizes.rail.height
      const parts = [upright(form.cap, form.top - lid, form.top, { of: 'wood', bevel: 0.004 })]
      if (joint.on !== 'step') return [upright(form.spot, joint.on === 'landing' ? landingLow(form.foot) : form.foot, form.top - lid + 0.004, { of: 'frame' }), ...parts]
      parts.push(upright(form.spot, form.foot, form.top - lid + 0.004, { of: 'frame' }))
      // Under it the wall goes on beside the last step, down to the flight's underside.
      for (const { leg: at, end } of joint.ends) {
        const leg = railing.legs[at]
        if (leg.on.kind !== 'steps') continue
        const length = lengthOf(leg.line)
        const { flight, from } = leg.on
        const dir = wayTo(leg.line[0], leg.line[leg.line.length - 1])
        const half = Math.abs(dot(form.spot.dir, dir)) > 0.5 ? form.spot.half[0] : form.spot.half[1]
        const middle = dot({ x: form.spot.middle.x - leg.line[0].x, z: form.spot.middle.z - leg.line[0].z }, dir)
        const [a, b] = end === 1 ? [middle - half, Math.min(middle + half, flightLength(flight) - from)] : [middle - half, middle + half]
        if (b - a < 1e-6 || length < 1e-6) continue
        const [y, low] = wallFoot(leg, sizes.thick, a, b)
        if (form.foot <= Math.max(y, low)) continue
        parts.push({ kind: 'slab', of: 'frame', at: place(plus(leg.line[0], dir, a), y, dir), length: b - a, foot: [0, low - y], head: [form.foot - y, form.foot - y], thick: sizes.wall!, skew: [0, 0], from: a })
      }
      return parts
    }
    case 'wall': {
      const view = joint.ends[0]
      const leg = railing.legs[view.leg]
      if (sizes.wall || !joint.face) return []
      const at = view.end === 0 ? leg.line[0] : leg.line[leg.line.length - 1]
      const near = view.end === 0 ? leg.line[1] : leg.line[leg.line.length - 2]
      // A thin plate on the wall, square to it, that the rail runs into.
      const square = rightOf(joint.face)
      const inward = dot(square, wayTo(at, near)) > 0 ? square : { x: -square.x, z: -square.z }
      // As thick as the rail is there, measured straight down; at a stair's side it keeps to the band.
      const thick = sizes.rail.height * steepOf(leg, sizes)
      const wide = sizes.rail.width + 2 * WALL_PLATE.round
      const size: [number, number, number] = [WALL_PLATE.deep, thick + 2 * WALL_PLATE.round, leg.owner === 'stair' ? Math.min(wide, sizes.band) : wide]
      // White on a white wall it would not be seen: White classic's is of the rail's wood, Glass's of the clamps' steel.
      const of = sizes.pane ? 'steel' : sizes.bar?.round ? 'frame' : 'wood'
      return [{ kind: 'plate', of, thin: true, at: place(at, leg.y[view.end] - thick / 2, inward), size, bevel: WALL_PLATE.bevel }]
    }
    default:
      return []
  }
}

/** What a railing's joints are, and where every leg's parts begin and end. */
export function formsOf(railing: Railing, sizes: Sizes): { forms: Form[]; starts: [Start, Start][] } {
  const forms = railing.joints.map((joint) => formOf(railing, joint, sizes))
  const none: Start = { rail: 0, skew: 0, fill: 0, fillSkew: 0 }
  const starts = railing.legs.map((): [Start, Start] => [none, none])
  railing.joints.forEach((joint, i) => {
    for (const end of joint.ends) starts[end.leg][end.end] = startOf(railing, joint, forms[i], end, sizesAlong(railing.legs[end.leg], sizes))
  })
  return { forms, starts }
}

export function drawRailing(railing: Railing, sizes: Sizes): Drawn {
  const { forms, starts } = formsOf(railing, sizes)
  const drawn: Drawn = { stair: [], hole: [] }
  const taken = forms.flatMap((form, i) => (form.form === 'post' && railing.joints[i].owner === 'stair' ? [form] : []))
  railing.legs.forEach((leg, i) => {
    const own = sizesAlong(leg, sizes)
    const into = drawn[leg.owner]
    into.push(...railParts(leg, starts[i], own))
    if (leg.held === 'wall') into.push(...bracketParts(leg, own))
    else if (own.bar) into.push(...barParts(leg, starts[i], own, leg.owner === 'hole' ? taken.filter((post) => post.top > leg.y[0] - 0.9).map(({ spot }) => spot) : []))
    else if (own.pane) into.push(...paneParts(leg, starts[i], own))
    else into.push(...wallParts(leg, starts[i], own))
  })
  forms.forEach((form, i) => drawn[railing.joints[i].owner].push(...jointParts(railing, i, form, sizes)))
  return drawn
}

export type { Place }
