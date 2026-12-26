// v55 (SPEC v55 rules 2, 12 and 14): a stair saved before v55, and what is worked out from it, stays the same to the last
// number: its flights, handrails and undersides, the railing round its hole, what Walk meets of it, and every railing as
// drawn. Taken by the code before v55 gave a stair its landings as a list; one short digest a case, so a failure names it.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairRise } from '../../core/levels'
import { stairPlan } from '../../core/stairs'
import type { HouseDoc, Railing, RailingKind, Stair, StairKind } from '../../core/types'
import { houseView } from '../../core/view'
import { referenceHouses } from '../../dev/referenceHouses'
import { stairParts } from '../../scene/walk/meets'
import { solidOutlines } from '../railings/railingBody'
import { railingBoxes, railingWalls } from '../railings/railingGeometry'
import { screenDraws } from '../railings/screen/screenDraw'
import { screenBoxes } from '../railings/screen/screenFace'
import { railingParts, stairRuns, voidRuns } from '../voids/railing'
import { at, house, rect } from '../voids/testDocs'
import { stairRails } from './handrails'
import { stairUndersides } from './stairGeometry'
import { STAIR_DERIVED_BEFORE_V55 } from './stairDerivedSnapshot.data'

const KINDS: StairKind[] = ['straight', 'l', 'u', 'spiral']
const WIDTHS = [0.6, 0.9, 1]
const TURNS = ['left', 'right'] as const
const HANDRAILS = ['left', 'right', 'both'] as const
const RAILING_KINDS: RailingKind[] = ['bars', 'glass', 'solid', 'picket', 'slatted', 'panel', 'wire']

/** A short digest of a value, every number whole and -0 told from 0 (a turn by atan2 reads the two apart). */
function digest(value: unknown): string {
  const text = JSON.stringify(value, (_, v: unknown) => (Object.is(v, -0) ? '-0' : v))
  let [h1, h2] = [0xdeadbeef, 0x41c6ce57]
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36)
}

const stairOf = (kind: StairKind, width: number, turn: 'left' | 'right', more: Partial<Stair> = {}): Stair => ({
  id: 's',
  levelId: 'ground',
  at: { x: -2.3, z: turn === 'right' ? -1 : 1 },
  dir: 0,
  width,
  finish: DEFAULT_FINISH.stair(),
  kind,
  turn,
  railing: true,
  handrail: 'both',
  ...more,
})

/** Every shape of stair in a room with a level above it, and railings of every kind: the reference houses lack most of them. */
function ownHouses(): Record<string, HouseDoc> {
  const houses: Record<string, HouseDoc> = {}
  for (const kind of KINDS)
    for (const turn of TURNS) {
      const doc = house()
      doc.stairs.s = stairOf(kind, 0.9, turn, kind === 'spiral' ? { at: at(0, 0) } : {})
      houses[`${kind}-${turn}`] = doc
    }
  // On a platform, another way round, with a going and a split of its own; an opening drawn beside its hole.
  const raised = house()
  raised.floors.p = { id: 'p', levelId: 'ground', nodes: rect(-3, -2, -1.5, 2), height: 0.45, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
  raised.stairs.s = stairOf('u', 0.7, 'right', { base: 0.45, going: 0.25, split: 5, handrail: 'left' })
  raised.stairs.t = stairOf('l', 0.6, 'left', { id: 't', at: at(2.6, 1.6), dir: 2, handrail: 'right' })
  raised.voids.v = { id: 'v', levelId: 'l1', nodes: rect(-2.3, 0.4, 0.5, 1.2), railing: true, railingFinish: DEFAULT_FINISH.steel() }
  houses.raised = raised
  const railed = house()
  RAILING_KINDS.forEach((kind, i) => {
    const railing: Railing = { id: kind, levelId: i % 2 ? 'l1' : 'ground', nodes: [at(-2.5, -1.5 + i * 0.4), at(1, -1.5 + i * 0.4), at(2.2, -1 + i * 0.3)], kind, height: 1, finish: DEFAULT_FINISH.steel() }
    railed.railings[kind] = railing
  })
  houses.railed = railed
  return houses
}

/** Everything worked out from a stair or a railing, a digest a case. */
export function stairDerivedNow(): Record<string, string> {
  const now: Record<string, string> = {}
  const take = (key: string, value: unknown) => void (now[key] = digest(value))
  const undersides = (stair: Stair, height: number) =>
    stairUndersides(stairPlan(stair, height)).map(({ part, ring, height: under }) => ({ part, ring, under: ring.map(under), middle: under({ f: (ring[0].f + ring[2].f) / 2, s: (ring[0].s + ring[2].s) / 2 }) }))
  for (const kind of KINDS)
    for (const width of WIDTHS)
      for (const turn of TURNS) {
        const key = `${kind}/${width}/${turn}`
        const stair = stairOf(kind, width, turn)
        const plan = stairPlan(stair, 3.2)
        // The older snapshot cannot tell -0 from 0, and a flight is turned by atan2 of these.
        take(`flights/${key}`, plan.flights.map(({ at, along }) => ({ at, along })))
        take(`outline/${key}`, [plan.outline, plan.arrival])
        take(`undersides/${key}`, undersides(stair, 3.2))
        for (const handrail of HANDRAILS) take(`rails/${key}/${handrail}`, stairRails({ width, handrail }, plan))
      }
  for (const [name, doc] of Object.entries({ ...referenceHouses(), ...ownHouses() })) {
    const view = houseView(doc)
    for (const stair of Object.values(doc.stairs)) {
      const runs = stairRuns(doc, stair)
      take(`${name}/${stair.id}/runs`, [runs, railingParts(runs)])
      take(`${name}/${stair.id}/walk`, stairParts(view, stair))
      take(`${name}/${stair.id}/undersides`, undersides(stair, stairRise(doc, stair)))
    }
    for (const shape of Object.values(doc.voids)) {
      const runs = voidRuns(doc, shape)
      take(`${name}/${shape.id}/runs`, [runs, railingParts(runs)])
    }
    for (const railing of Object.values(view.railings)) {
      const drawn = railing.kind === 'screen' ? [screenDraws(railing, 0), screenBoxes(railing)] : railing.kind === 'solid' ? solidOutlines(view, railing) : railingBoxes(railing)
      take(`${name}/${railing.id}/railing`, [drawn, railingWalls(railing.nodes, railing.kind, railing, view)])
    }
  }
  return now
}

describe('what is worked out from the stairs and railings before v55', () => {
  it('is the same to the last number', () => {
    const now = stairDerivedNow()
    expect(Object.keys(now).length).toBeGreaterThan(150)
    // Every kind of stair must have a railing round its hole here, or the digests would hold nothing.
    const { straight, ...rest } = Object.fromEntries(KINDS.map((kind) => [kind, stairRuns(ownHouses()[`${kind}-right`], ownHouses()[`${kind}-right`].stairs.s).length]))
    expect([straight, ...Object.values(rest)].every((count) => count > 0)).toBe(true)
    expect(now).toEqual(STAIR_DERIVED_BEFORE_V55)
  })
})
