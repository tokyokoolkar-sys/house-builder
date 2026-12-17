// v38 (SPEC v38 rules 16, 17 and 19): wraps kept whole after every change. Run by the store on each commit (with the
// doc before it) and on each load (without). Pure: no React, no three; changes the given doc in place.
import { unwrappedPattern } from '../../../core/facadePattern'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, HouseDoc, Id, Side } from '../../../core/types'
import { wrapChain, type WrapChain } from './chain'
import { atsAlong, faceLength, wrapStretches } from './stretch'

type Member = { wallId: Id; side: Side; at: number; back: boolean }
const SIDES = ['left', 'right'] as const

/** Whether any wall face holds a wrap. */
const anyWrap = (doc: HouseDoc) => Object.values(doc.walls).some((wall) => wall.facade?.left?.wrap || wall.facade?.right?.wrap)

/** A layer without its place in a wrap. */
function withoutWrap(layer: Facade): Facade {
  const rest = { ...layer }
  delete rest.wrap
  return rest
}
/** What every face of a wrap shares (rule 20), as text. */
const shared = (layer: Facade): string => JSON.stringify(withoutWrap(layer))

/** The face's layer with the wrap dropped, its pattern measured from its own start (rule 21). */
export function unwrappedLayer(doc: HouseDoc, wallId: Id, side: Side): Facade | undefined {
  const layer = doc.walls[wallId]?.facade?.[side]
  if (!layer?.wrap) return layer
  const { wrap } = layer
  const rest = withoutWrap(layer)
  if (!rest.pattern) return rest
  const wall = doc.walls[wallId]
  // Its own length, on the wall as the wrap walked it (the same either way round).
  const length = faceLength(wall, side, facadeLimits(rest).gap)
  return { ...rest, pattern: unwrappedPattern(rest.pattern, wrap, length) }
}

function setLayer(doc: HouseDoc, wallId: Id, side: Side, layer: Facade | undefined) {
  const wall = doc.walls[wallId]
  const facade = { ...wall.facade }
  if (layer) facade[side] = layer
  else delete facade[side]
  wall.facade = facade
}

/** Every wall face holding a wrap, by wrap id, each list by wall id then side. */
function membersById(doc: HouseDoc): Map<string, Member[]> {
  const byId = new Map<string, Member[]>()
  for (const wall of Object.values(doc.walls).sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0))) {
    for (const side of SIDES) {
      const wrap = wall.facade?.[side]?.wrap
      if (!wrap) continue
      byId.set(wrap.id, [...(byId.get(wrap.id) ?? []), { wallId: wall.id, side, at: wrap.at, back: wrap.back }])
    }
  }
  return byId
}

/** The chain run the other way: each face walked back, a ring still from the same face. */
function reversed(chain: WrapChain): WrapChain {
  const faces = chain.faces.map((face) => ({ ...face, back: !face.back })).reverse()
  if (chain.closed) faces.unshift(faces.pop()!)
  return { faces, closed: chain.closed }
}

/** `at`s this close are one: float noise from working them out again. */
const SAME_AT = 1e-6

/**
 * Rule 19: the run's `at`s following on from one another (`along`, from 0), all moved by the one amount that keeps the
 * most faces' stored `at` (a tie: the first face's), so the fewest faces' copies move.
 */
function keptAts(along: readonly number[], stored: readonly number[]): number[] {
  const shifts = along.map((at, k) => stored[k] - at)
  let best = shifts[0]
  let most = 0
  for (const shift of shifts) {
    const count = shifts.filter((other) => Math.abs(other - shift) <= SAME_AT).length
    if (count > most) [best, most] = [shift, count]
  }
  // The faces already there keep their own number exactly, so a settled doc settles to itself.
  return along.map((at, k) => (Math.abs(at + best - stored[k]) <= SAME_AT ? stored[k] : at + best))
}

/** Rule 16: one change to a face of a wrap, copied to every face of it (the first changed face's, by wall id). */
function fanOut(before: HouseDoc, doc: HouseDoc) {
  for (const [id, members] of membersById(doc)) {
    const changed = members.find(({ wallId, side }) => {
      const old = before.walls[wallId]?.facade?.[side]
      return old?.wrap?.id === id && shared(old) !== shared(doc.walls[wallId].facade![side]!)
    })
    if (!changed) continue
    const layer = withoutWrap(doc.walls[changed.wallId].facade![changed.side]!)
    for (const { wallId, side } of members) {
      const own = doc.walls[wallId].facade![side]!.wrap!
      setLayer(doc, wallId, side, { ...structuredClone(layer), wrap: own })
    }
  }
}

/**
 * Rules 17 and 19: each wrap's faces grouped into runs still joined by rule 11, each run from the face with the least
 * `at` walked its stored way. The run with the most faces (a tie: the one holding the lowest wall id) keeps the id,
 * each other run of two or more a new one, and a lone face leaves the wrap with its pattern measured from its own
 * start. In every run the `at`s follow on through each joint, kept where most faces already stand (keptAts).
 */
function reform(doc: HouseDoc) {
  for (const [id, members] of membersById(doc)) {
    const left = new Map(members.map((m) => [`${m.wallId}:${m.side}`, m]))
    const runs: { chain: WrapChain }[] = []
    const stored = (wallId: Id, side: Side) => members.find((m) => m.wallId === wallId && m.side === side)!.at
    while (left.size) {
      const start = [...left.values()].reduce((best, m) => (m.at < best.at ? m : best))
      const walked = wrapChain(doc, start, (face) => left.has(`${face.wallId}:${face.side}`))
      const chain = start.back ? reversed(walked) : walked
      for (const face of chain.faces) left.delete(`${face.wallId}:${face.side}`)
      if (!chain.faces.length) {
        left.delete(`${start.wallId}:${start.side}`)
        continue
      }
      runs.push({ chain })
    }
    const lowest = (run: { chain: WrapChain }) => run.chain.faces.reduce((low, f) => (f.wallId < low ? f.wallId : low), run.chain.faces[0].wallId)
    runs.sort((p, q) => q.chain.faces.length - p.chain.faces.length || (lowest(p) < lowest(q) ? -1 : 1))
    runs.forEach((run, k) => {
      if (run.chain.faces.length < 2) {
        const [{ wallId, side }] = run.chain.faces
        setLayer(doc, wallId, side, unwrappedLayer(doc, wallId, side))
        return
      }
      const runId = k === 0 ? id : crypto.randomUUID()
      const gap = facadeLimits(doc.walls[run.chain.faces[0].wallId].facade![run.chain.faces[0].side]!).gap
      const ats = keptAts(atsAlong(wrapStretches(doc, run.chain, gap), 0), run.chain.faces.map((f) => stored(f.wallId, f.side)))
      run.chain.faces.forEach(({ wallId, side, back }, i) => {
        const layer = doc.walls[wallId].facade![side]!
        const wrap = { id: runId, at: ats[i], back }
        if (JSON.stringify(layer.wrap) !== JSON.stringify(wrap)) setLayer(doc, wallId, side, { ...layer, wrap })
      })
    })
  }
}

/**
 * Keeps the doc's wraps whole (SPEC v38 rules 16, 17 and 19): a wrap on a layer that is no pattern is dropped; with
 * `before`, a change to one face of a wrap goes to all its faces; then every wrap re-forms into the runs still joined.
 * Does nothing to a doc with no wraps, and nothing more to a doc it has just settled.
 */
export function settleWraps(before: HouseDoc | null, doc: HouseDoc): void {
  if (!anyWrap(doc)) return
  for (const wall of Object.values(doc.walls)) {
    for (const side of SIDES) {
      const layer = wall.facade?.[side]
      if (layer?.wrap && (layer.kind !== 'pattern' || !layer.pattern)) setLayer(doc, wall.id, side, withoutWrap(layer))
    }
  }
  if (before && anyWrap(before)) fanOut(before, doc)
  reform(doc)
}
