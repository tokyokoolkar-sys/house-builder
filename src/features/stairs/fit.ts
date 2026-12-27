// A stair fitted between walls (SPEC v11 Q11). Pure.
// A side that comes within reach of a wall face running the same way as the climb snaps onto that face.
// Then, across the stair: a face 0.6–2.0 m away (v12; 0.9–1.2 m before) makes the stair exactly that wide, centred
// in the gap; nearer than 0.6 m nothing is fitted and the stair keeps its width; further than 2.0 m it keeps its
// width against the first wall.
import { STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import { stairDirection, stairPoint, type StairFlight, type StairLocal, type StairPlan } from '../../core/stairs'
import type { HouseDoc, Id, Stair, Vec2 } from '../../core/types'
import { straightFaces } from '../../core/wallFaces'

const EPSILON = 1e-6
const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0

interface Face {
  /** across the stair, from its foot's middle, positive to its right */
  side: number
  /** +1 when the face looks to the stair's right (its wall lies to the left), -1 the other way */
  looks: 1 | -1
}

/** The wall faces parallel to a line that run alongside `length` of it, measured across it from `at`. */
function facesAlongside(doc: HouseDoc, levelId: Id, at: Vec2, along: Vec2, length: number): Face[] {
  const right = { x: -along.z, z: along.x }
  const across = (p: Vec2) => (p.x - at.x) * right.x + (p.z - at.z) * right.z
  const forward = (p: Vec2) => (p.x - at.x) * along.x + (p.z - at.z) * along.z
  const faces: Face[] = []
  for (const wall of wallsOnLevel(doc, levelId)) {
    const pair = straightFaces(wall)
    if (!pair) continue
    const centre = across(wall.a)
    for (const [a, b] of pair) {
      // Parallel to the climb: both ends the same distance across.
      if (Math.abs(across(a) - across(b)) > EPSILON) continue
      const from = Math.min(forward(a), forward(b))
      const to = Math.max(forward(a), forward(b))
      if (Math.min(to, length) - Math.max(from, 0) <= EPSILON) continue
      const side = across(a)
      faces.push({ side, looks: side > centre ? 1 : -1 })
    }
  }
  return faces
}

/**
 * Where the stair stands once fitted: its new foot and width, or null when no face is within `radius` metres of
 * either side, or the gap is narrower than any stair (the stair stays as it is).
 * `length` is the stair's run (stairLength of its level height).
 */
export function fitStair(
  doc: HouseDoc,
  stair: Pick<Stair, 'levelId' | 'at' | 'dir' | 'width'>,
  length: number,
  radius: number,
): Pick<Stair, 'at' | 'width'> | null {
  const faces = facesAlongside(doc, stair.levelId, stair.at, stairDirection(stair.dir), length)
  const half = stair.width / 2
  // A right side meets a face looking left (its wall further right); a left side, one looking right.
  const catches = faces
    .map((face) => ({ face, gap: face.looks === -1 ? Math.abs(face.side - half) : Math.abs(face.side + half) }))
    .filter(({ gap }) => gap <= radius)
    .sort((p, q) => p.gap - q.gap)
  if (catches.length === 0) return null
  const first = catches[0].face
  // Into the stair from the first face: toward its left when the face is on the right, and back.
  const inward = first.looks === -1 ? -1 : 1
  const opposite = faces
    .filter((face) => face.looks === -first.looks && (face.side - first.side) * inward > EPSILON)
    .map((face) => Math.abs(face.side - first.side))
    .sort((p, q) => p - q)[0]
  let width = stair.width
  // v12: no refusal; a gap no stair fits leaves it as it was.
  if (opposite !== undefined && opposite < STAIR_WIDTH_MIN - EPSILON) return null
  if (opposite !== undefined && opposite <= STAIR_WIDTH_MAX + EPSILON) width = tidy(opposite)
  const middle = first.side + (inward * width) / 2
  const along = stairDirection(stair.dir)
  const right = { x: -along.z, z: along.x }
  return { width, at: { x: tidy(stair.at.x + right.x * middle), z: tidy(stair.at.z + right.z * middle) } }
}

/** The way a flight climbs in the house, and what lies to the right of someone climbing it. */
export function flightWays(stair: Pick<Stair, 'dir'>, flight: Pick<StairFlight, 'along'>): { along: Vec2; right: Vec2 } {
  const way = stairDirection(stair.dir)
  const { f, s } = flight.along
  const along = { x: way.x * f - way.z * s + 0, z: way.z * f + way.x * s + 0 }
  return { along, right: { x: -along.z + 0, z: along.x } }
}

/** An edge of a stair in the house, with what is outside the stair on the right of it. */
interface Edge {
  from: Vec2
  along: Vec2
  length: number
}

/** v55 (SPEC v55 rule 33): the edges a stair catches on walls with besides its first flight: the last flight's sides, and those of a landing where no flight meets it. */
function outerEdges(stair: Pick<Stair, 'at' | 'dir'>, { flights, landings, width }: StairPlan): Edge[] {
  // Between two corners in the stair's frame, whichever way round has `out` on its right.
  const edge = (a: StairLocal, b: StairLocal, out: StairLocal): Edge => {
    const length = Math.abs(b.f - a.f) + Math.abs(b.s - a.s)
    const along = { f: (b.f - a.f) / length, s: (b.s - a.s) / length }
    const rightWay = -along.s * out.f + along.f * out.s > 0
    const turned = rightWay ? along : { f: -along.f, s: -along.s }
    return { from: stairPoint(stair, rightWay ? a : b), along: flightWays(stair, { along: turned }).along, length }
  }
  const last = flights[flights.length - 1]
  const run = (last.risers - 1) * last.going
  const sides = [1, -1].map((sign) => {
    const out = { f: -last.along.s * sign, s: last.along.f * sign }
    const foot = { f: last.at.f + (out.f * width) / 2, s: last.at.s + (out.s * width) / 2 }
    return edge(foot, { f: foot.f + last.along.f * run, s: foot.s + last.along.s * run }, out)
  })
  const round = landings.flatMap(({ from, to }, i) => {
    const [f0, f1] = [Math.min(from.f, to.f), Math.max(from.f, to.f)]
    const [s0, s1] = [Math.min(from.s, to.s), Math.max(from.s, to.s)]
    const [came, goes] = [flights[i].along, flights[i + 1].along]
    const met = ({ f, s }: StairLocal) => (f === -came.f && s === -came.s) || (f === goes.f && s === goes.s)
    return [
      { out: { f: 1, s: 0 }, a: { f: f1, s: s0 }, b: { f: f1, s: s1 } },
      { out: { f: -1, s: 0 }, a: { f: f0, s: s0 }, b: { f: f0, s: s1 } },
      { out: { f: 0, s: 1 }, a: { f: f0, s: s1 }, b: { f: f1, s: s1 } },
      { out: { f: 0, s: -1 }, a: { f: f0, s: s0 }, b: { f: f1, s: s0 } },
    ].flatMap(({ out, a, b }) => (met(out) ? [] : [edge(a, b, out)]))
  })
  return [...sides, ...round]
}

/**
 * v55 (SPEC v55 rule 33): a stair with landings, moved so that its landings and its last flight stand against the walls
 * within `radius` of them, each way by itself, so a landing goes into a corner. `held`: its first flight has caught
 * already and keeps it from moving across its climb. Null when nothing is caught.
 */
export function fitLandings(doc: HouseDoc, stair: Pick<Stair, 'levelId' | 'at' | 'dir'>, plan: StairPlan, radius: number, held: boolean): Vec2 | null {
  const climb = stairDirection(stair.dir)
  const caught = outerEdges(stair, plan).flatMap(({ from, along, length }) => {
    const out = { x: -along.z, z: along.x }
    const lengthways = Math.abs(out.x * climb.x + out.z * climb.z) > 0.5
    if (held && !lengthways) return []
    return facesAlongside(doc, stair.levelId, from, along, length)
      .filter((face) => face.looks === -1 && Math.abs(face.side) <= radius)
      .map(({ side }) => ({ lengthways, off: Math.abs(side), by: { x: out.x * side, z: out.z * side } }))
  })
  const nearest = (lengthways: boolean) => caught.filter((one) => one.lengthways === lengthways).sort((p, q) => p.off - q.off)[0]?.by
  const [far, across] = [nearest(true), nearest(false)]
  if (!far && !across) return null
  return { x: tidy(stair.at.x + (far?.x ?? 0) + (across?.x ?? 0)), z: tidy(stair.at.z + (far?.z ?? 0) + (across?.z ?? 0)) }
}
