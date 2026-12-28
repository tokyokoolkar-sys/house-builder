// v55 (SPEC v55 rules 19 and 20): a rail that ends where a wall has a doorway or a window ends free, as with no wall there: a plate
// or a bracket is fixed to a wall and to nothing else.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { stairRise } from '../../core/levels'
import { styledStair } from '../../core/stairStyles'
import { stairPlan } from '../../core/stairs'
import type { HouseDoc, Opening, Railing, Stair, StairStyle, Vec2, Wall } from '../../core/types'
import { addWall, at, rect } from '../voids/testDocs'
import { addOpening } from '../walls/testDocs'
import { railingLayout, railingWallsNear, stairLayout, stairRailing, stairSite } from './layout'
import type { Railing as Lines } from './legs'
import type { Part } from './parts'

const STYLES: StairStyle[] = ['classic', 'steelWood', 'glass', 'plaster']
const HEAD = 17 * 0.28

type Hole = Partial<Opening>
const DOOR: Hole = { width: 1, height: 2.4, sill: 0 }
/** the walls a case is about, by id, each with its opening */
type Own = Record<string, { level?: string; a: Vec2; b: Vec2; hole?: Hole } & Partial<Pick<Wall, 'bulge' | 'base' | 'height'>>>

/** A room of 20 x 20 m on two storeys of 3 m, and these walls in it. */
function hall(own: Own): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [{ id: 'ground', height: 3 }, { id: 'up', height: 3 }]
  const room = rect(-10, -10, 10, 10)
  for (const { id } of doc.levels) room.forEach((a, i) => addWall(doc, `${id}-${i}`, id, a, room[(i + 1) % 4]))
  for (const [id, { level = 'up', a, b, hole, ...more }] of Object.entries(own)) {
    addWall(doc, id, level, a, b)
    Object.assign(doc.walls[id], more)
    if (hole) Object.assign(addOpening(doc, `in-${id}`, id, Math.hypot(b.x - a.x, b.z - a.z) / 2).openings[`in-${id}`], hole)
  }
  return doc
}
const across = (x: number, hole?: Hole, more: Partial<Own[string]> = {}): Own => ({ w: { a: at(x, -3), b: at(x, 3), hole, ...more } })

function stairIn(own: Own, style: StairStyle, patch: Partial<Stair> = {}) {
  const doc = hall(own)
  const plain: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 1, railing: true, handrail: 'auto', finish: { kind: 'wood', color: '#be9060' }, ...patch }
  const stair = { ...styledStair(plain, style), style }
  doc.stairs.s = stair
  const height = stairRise(doc, stair)
  const site = stairSite(doc, stair)
  return { site, railing: stairRailing(stair, stairPlan(stair, height), height, site), ...stairLayout(stair, height, site) }
}

/** the walls and parts of a railing 2 m long that ends 1 m before the middle of the wall `across(1.075)` */
function railingIn(own: Own, style: StairStyle, patch: Partial<Pick<Railing, 'nodes' | 'height' | 'base'>> = {}) {
  const railing = { levelId: 'up', nodes: [at(-1, 0), at(1, 0)], height: 1, ...patch }
  const walls = railingWallsNear(hall(own), railing)
  return { walls, parts: railingLayout(style, railing, walls) }
}
const plates = (parts: readonly Part[]) => parts.filter(({ kind }) => kind === 'plate')

describe.each(STYLES)('%s: a rail that ends in a doorway ends as with no wall there', (style) => {
  it.each([
    ['at the head', (hole?: Hole) => across(HEAD + 0.08, hole)],
    ['at the foot', (hole?: Hole) => across(-0.08, hole, { level: 'ground' })],
  ])("a stair's own, %s", (_, own) => {
    const free = stairIn({}, style).stair
    // Without the door it goes on to the wall: this is what the door must change.
    expect(stairIn(own(), style).stair).not.toEqual(free)
    expect(stairIn(own(DOOR), style).stair).toEqual(free)
  })

  it('a railing of its own, from either side of the wall and whichever way that was drawn', () => {
    const free = railingIn({}, style).parts
    const back = { nodes: [at(3.15, 0), at(1.15, 0)] }
    for (const own of [across(1.075, DOOR), { w: { a: at(1.075, 3), b: at(1.075, -3), hole: DOOR } }]) {
      expect(railingIn(own, style).parts).toEqual(free)
      expect(railingIn(own, style, back).parts).toEqual(railingIn({}, style, back).parts)
    }
    expect(railingIn(across(1.075), style).parts).not.toEqual(free)
  })

  it('the railing round a hole: free on the side of the door, on the wall on the other', () => {
    const kinds = ({ joints, legs }: Lines) =>
      Object.fromEntries(
        joints
          .filter(({ owner, kind }) => owner === 'hole' && kind !== 'meet')
          .map(({ kind, ends: [{ leg, end }] }) => [legs[leg].line[end === 0 ? 0 : legs[leg].line.length - 1].z > 0 ? 'door' : 'wall', kind]),
      )
    const door = { width: 0.9, height: 2.1, sill: 0, offset: 3.75 }
    expect(kinds(stairIn(across(-0.075), style).railing)).toEqual({ door: 'wall', wall: 'wall' })
    expect(kinds(stairIn(across(-0.075, door), style).railing)).toEqual({ door: 'end', wall: 'wall' })
  })
})

describe('where an opening is in the way of the plate, and where it is not', () => {
  const free = railingIn({}, 'classic').parts
  const wall = railingIn(across(1.075), 'classic').parts
  // The rail's top is 1 m up; its plate reaches from 0.925 to 1.025 m, 0.055 m to either side.
  it.each<[string, Hole, readonly Part[]]>([
    ['a window open at that height', { width: 1, height: 1.2, sill: 0.5, fill: 'glass' }, free],
    ['glass that does not open', { width: 1, height: 1.2, sill: 0.5, fill: 'glass', glazing: 'fixed' }, free],
    ['a window whose sill the plate lies partly over', { width: 1, height: 1.2, sill: 1 }, free],
    ['under a sill', { width: 1, height: 1.2, sill: 1.05 }, wall],
    ['over the head', { width: 1, height: 0.9, sill: 0 }, wall],
    ['a door whose side the plate lies partly over', { ...DOOR, offset: 3.54 }, free],
    ['beside a door', { ...DOOR, offset: 3.56 }, wall],
    ['a round window', { width: 1, height: 1, sill: 0.5, shape: 'round' }, free],
    ['the wall beside the top of a round window', { width: 1, height: 1, sill: 0.06, shape: 'round', offset: 3.45 }, wall],
    ['the wall in the corner over an arch', { width: 1, height: 1.05, sill: 0, shape: 'arch', offset: 3.44 }, wall],
  ])('%s', (_, hole, as) => {
    expect(railingIn(across(1.075, hole), 'classic').parts).toEqual(as)
  })

  it('a rail that climbs to the wall has its plate where it arrives, not where it was a step before', () => {
    // At the head the plate reaches from 0.8 to 0.94 m over the floor upstairs; 0.2 m before the wall the rail is 0.12 m lower.
    const head = (hole?: Hole) => stairIn(across(HEAD + 0.08, hole), 'classic').stair
    expect(head({ width: 1, height: 0.55, sill: 0.2 })).toEqual(head())
    expect(head({ width: 1, height: 1, sill: 0.92 })).toEqual(stairIn({}, 'classic').stair)
  })

  it('an opening in a wall that hangs is as high as it is drawn', () => {
    const hung = (sill: number) => railingIn(across(1.075, { width: 1, height: 0.5, sill }, { base: 0.5, height: 1.5 }), 'classic').parts
    expect(hung(0.3)).toEqual(free)
    expect(hung(0.6)).toEqual(wall)
  })

  it('a curved wall has its door where that is drawn', () => {
    const bowed = (offset: number) => railingIn(across(1.075, { ...DOOR, offset }, { bulge: 0.3 }), 'classic', { nodes: [at(-1, 0), at(1.3, 0)] }).parts
    const none = railingIn({}, 'classic', { nodes: [at(-1, 0), at(1.3, 0)] }).parts
    expect(plates(bowed(1))).toHaveLength(1)
    expect(bowed(3.02)).toEqual(none)
  })

  it('goes by the piece of an opening each wall has: of one that runs on into the next wall, and of one from the storey below', () => {
    // The window stands on the lower of two walls in one line and runs 0.5 m on into the other, where the rail ends.
    const joined: Own = { v: { a: at(1.075, -3), b: at(1.075, -0.3), hole: { width: 1.6, height: 1.2, sill: 0.5, offset: 2.4 } }, w: { a: at(1.075, -0.3), b: at(1.075, 3) } }
    expect(railingIn(joined, 'classic').parts).toEqual(free)
    // Its plate over the joint, and the opening on the other side of that only.
    const beside: Own = { v: { a: at(1.075, -3), b: at(1.075, -0.04), hole: { ...DOOR, offset: 2.46 } }, w: { a: at(1.075, -0.04), b: at(1.075, 3) } }
    expect(railingIn(beside, 'classic').parts).toEqual(free)
    const tall: Own = { below: { level: 'ground', a: at(1.075, -3), b: at(1.075, 3), hole: { width: 1, height: 4, sill: 0.8, fill: 'none' } }, w: { a: at(1.075, -3), b: at(1.075, 3) } }
    expect(railingIn(tall, 'classic').parts).toEqual(free)
  })

  it('a rail that comes in slantwise through a doorway is not fixed to the far side of the wall', () => {
    const nodes = [at(-1, -1.2), at(1, 0.4)]
    expect(railingIn(across(1.075, DOOR), 'classic', { nodes }).parts).toEqual(railingIn({}, 'classic', { nodes }).parts)
  })
})

describe('a handrail held on a wall with a door in it', () => {
  const beside = (hole?: Hole): Own => ({ w: { level: 'ground', a: at(-1, -0.6), b: at(5.5, -0.6), hole } })
  const own = (hole?: Hole) => stairIn(beside(hole), 'classic', { handrail: 'left' }).railing.legs.find(({ held }) => held === 'wall')!

  it('has no bracket in the doorway, and all the others', () => {
    const all = own().brackets!
    // The door from x = 1 to 2, as high as the storey: over those steps the rail is some 1.9 to 2.5 m up.
    const left = own({ width: 1, height: 2.9, sill: 0, offset: 2.5 }).brackets!
    const x = ({ d }: { d: number }) => own().line[0].x + d
    expect(left).toEqual(all.filter((one) => x(one) < 1 - 0.024 || x(one) > 2 + 0.024))
    expect(left.length).toBeLessThan(all.length)
  })

  it('does not turn back into the doorway where it ends', () => {
    const ends = (hole?: Hole) => stairIn(beside(hole), 'glass', { handrail: 'left' }).stair.filter((part) => part.kind === 'rail' && part.climb === 0)
    const [foot, head] = ends()
    expect(ends({ width: 1, height: 2.4, sill: 0, offset: 1 })).toEqual([head])
    expect(ends({ width: 1, height: 2.4, sill: 0, offset: 2.5 })).toEqual([foot, head])
  })
})

it('a wall without an opening near the rail is told as it was before', () => {
  const plain = railingIn(across(1.075), 'classic').walls
  expect(Object.keys(plain[0])).toEqual(['quad', 'bottom', 'top'])
  // A window further along is none of the railing's business: sliding it there draws nothing anew.
  expect(railingIn(across(1.075, { width: 1, height: 1.2, sill: 0.5, offset: 5 }), 'classic').walls).toEqual(plain)
})
