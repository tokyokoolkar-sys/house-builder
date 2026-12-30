// v44 (SPEC v44 D4): where a window runs up through a floor, the floor's edge stands behind the glass.
import { describe, expect, it } from 'vitest'
import { SLAB_THICKNESS, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import type { FloorShape, HouseDoc, Vec2, Wall } from '../../core/types'
import { docOutlines, jogs, outlineSteps } from '../../dev/fitSteps'
import { standingOf, throughPieces } from '../openings/runs'
import { standingProblem } from '../openings/stand'
import { addOpening, docWith, type Ends } from '../walls/testDocs'
import { wallRests } from './besideWalls'
import { drawnOutline } from './flush'
import { slabTest, tallInto } from './slab'

const P = (x: number, z: number): Vec2 => ({ x, z })

/** A 6 x 4 m room on the ground and the same room on 'l1' over it; a window on the ground's south wall from 1 m up, through the floor. */
function house(through = true): HouseDoc {
  const room: Record<string, Ends> = { s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] }
  const doc = docWith({ ...room, ...Object.fromEntries(Object.entries(room).map(([id, ends]) => [`u${id}`, ends])) })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  for (const id of Object.keys(room)) doc.walls[`u${id}`].levelId = 'l1'
  addOpening(doc, 'o', 's', 3, 'windowSmall')
  // From 1 m up to 1.3 m into the wall above (its bottom is a slab over the ground's top), or under the ground's top.
  Object.assign(doc.openings.o, { width: 2, sill: 1, height: through ? WALL_HEIGHT + SLAB_THICKNESS + 0.3 : 1.5 })
  return doc
}

const floor = (nodes: Vec2[]): FloorShape => ({ id: 'f', levelId: 'l1', nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } })

describe('a window through a floor', () => {
  it('stands, and gives the level above a piece of wall under it', () => {
    const doc = house()
    expect(standingProblem(doc, doc.openings.o)).toBeNull()
    expect(standingOf(doc, doc.openings.o).carriers.map((c) => [c.wall.id, c.storey])).toEqual([['s', 0], ['us', 1]])
    const [piece] = throughPieces(doc, 'l1')
    expect(piece).toMatchObject({ levelId: 'ground', a: P(2, 0), b: P(4, 0) })
    expect(tallInto(doc, 'l1')).toContain(piece)
    expect(throughPieces(house(false), 'l1')).toEqual([])
  })

  it('stops the room\'s slab inside the wall\'s inner face behind the glass, and at the outer face beside it', () => {
    const covers = slabTest(house(), 'l1')
    // The wall's line, and its body a centimetre in from the inner face (the room is to +z).
    expect(covers(P(3, 0))).toBe(false)
    expect(covers(P(3, WALL_THICKNESS / 2 - 0.01))).toBe(false)
    expect(covers(P(3, WALL_THICKNESS / 2 + 0.01))).toBe(true)
    expect(covers(P(1, 0))).toBe(true)
    expect(covers(P(5, -WALL_THICKNESS / 2 + 0.01))).toBe(true)
    // Without the window through it, the slab runs out over the whole wall.
    expect(slabTest(house(false), 'l1')(P(3, 0))).toBe(true)
  })

  it('stops a floor drawn on the level the same way, its step there no jog the fit check finds', () => {
    const doc = house()
    const drawn = drawnOutline(doc, floor([P(0, 0), P(6, 0), P(6, 4), P(0, 4)]))
    expect(pointInPolygon(P(3, WALL_THICKNESS / 2 - 0.01), drawn)).toBe(false)
    expect(pointInPolygon(P(3, WALL_THICKNESS / 2 + 0.01), drawn)).toBe(true)
    expect(pointInPolygon(P(1, -WALL_THICKNESS / 2 + 0.0005), drawn)).toBe(true)
    // It steps where it enters the window's stretch; the fit check leaves those steps out, as along a tall wall.
    expect(jogs(drawn).length).toBeGreaterThan(0)
    doc.floors.f = floor([P(0, 0), P(6, 0), P(6, 4), P(0, 4)])
    const [found] = docOutlines(doc)
    expect(outlineSteps(found.key, found.drawn, found.own, found.cover, found.tall)).toEqual([])
  })

  it('leaves out the rest of the wall above along the window, where the slab no longer lies under it', () => {
    // Beside the window the slab fills the wall's strip; along it the glass runs through: none of its rest is drawn.
    expect(wallRests(house()).get('us')).toEqual([])
  })
})

describe('a window through a floor, when its wall moves', () => {
  it('is refused by a junction move that leaves its own wall too short for it, as one on its wall alone always was', async () => {
    const { moveJunction } = await import('../walls/junction')
    const doc = house()
    // The ground's south wall ends at (6, 0); pulled back to (3.5, 0) the window (2 to 4 m) runs past its corner.
    expect(moveJunction(doc, 'ground', P(6, 0), P(3.5, 0))).toHaveProperty('error')
    expect(moveJunction(doc, 'ground', P(6, 0), P(4.5, 0))).toHaveProperty('doc')
  })
})

describe('a window through a floor, drawn', () => {
  it('shows whole while every wall under it is drawn whole, hides with its storey cut, and is cut off where the level above is not drawn', async () => {
    const { hiddenByCut } = await import('../openings/placement')
    const { openingCut } = await import('../openings/openingCut')
    const doc = house()
    const o = doc.openings.o
    const shown = (drawn: (wall: Wall) => number | null) => !hiddenByCut(o, openingCut(doc, o, drawn).cut)
    const whole = (wall: Wall) => WALL_HEIGHT - (wall.base ?? 0)
    expect(openingCut(doc, o, whole)).toMatchObject({ clip: null })
    expect(shown(whole)).toBe(true)
    // The ground walls cut by a cutaway, or the walls above cut: hidden, as any opening taller than a cut.
    expect(shown((wall) => (wall.levelId === 'ground' ? 1.2 : whole(wall)))).toBe(false)
    expect(shown((wall) => (wall.levelId === 'ground' ? whole(wall) : 1.2))).toBe(false)
    // The level above not drawn (the ground floor active): shown, its glass cut off at the ground walls' top.
    const below = (wall: Wall) => (wall.levelId === 'ground' ? whole(wall) : null)
    expect(shown(below)).toBe(true)
    expect(openingCut(doc, o, below).clip).toBeCloseTo(WALL_HEIGHT, 9)
    // One reaching past its wall's top with no wall above it to run onto is red, so it shows (SPEC v44 rule 4; hidden until v57).
    const low = house()
    for (const id of ['us', 'ue', 'un', 'uw']) delete low.walls[id]
    expect(hiddenByCut(o, openingCut(low, low.openings.o, whole).cut)).toBe(false)
    expect(hiddenByCut(o, openingCut(low, low.openings.o, () => 1.2).cut)).toBe(true)
  })
})
