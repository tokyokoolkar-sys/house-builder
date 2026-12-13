// v24 (SPEC 24c H5, H9, H10): a wall that hangs closes no room on the level it hangs over, still closes the rooms of the
// levels it rises into, finds its outside there, and its height is checked from its bottom.
import { describe, expect, it } from 'vitest'
import { pointInPolygon } from '../../core/geometry'
import { WALL_NEEDS_HEIGHT } from '../../core/standing'
import type { Vec2 } from '../../core/types'
import { outerFaces } from '../rooms/dimensions'
import { SCREEN_X, screenHouse, screenOf, trialHouse } from './hangingTrial'
import { addOpening, docWith } from './testDocs'
import { outsideSide } from './thickness'
import { roomsFor } from './useRooms'
import { heightProblem } from './wallHeight'

/** A point inside the court, just in from the screen line. */
const COURT: Vec2 = { x: SCREEN_X - 0.5, z: 0 }
const holds = (rooms: { polygon: Vec2[] }[], p: Vec2) => rooms.some((room) => pointInPolygon(p, room.polygon))

describe('rooms and the street screen (SPEC H5)', () => {
  it('in the trial as saved, the ground wall on the screen line closes a ground room', () => {
    expect(holds(roomsFor(trialHouse(), 'ground'), COURT)).toBe(true)
  })

  it('hung, the screen closes no ground room, and the other ground rooms stay as they were', () => {
    const hung = screenHouse()
    const ground = roomsFor(hung, 'ground')
    expect(holds(ground, COURT)).toBe(false)
    expect(ground).toHaveLength(roomsFor(trialHouse(), 'ground').length - 1)
  })

  it('still closes the first-floor court, and the top level\'s court under its void', () => {
    const hung = screenHouse()
    expect(holds(roomsFor(hung, 'level-1'), COURT)).toBe(true)
    expect(holds(roomsFor(hung, 'level-2'), COURT)).toBe(true)
  })

  it("leaves the screen out of the ground's outside faces", () => {
    const hung = screenHouse()
    const reach = (rings: Vec2[][]) => Math.max(...rings.flat().map((p) => p.x))
    expect(reach(outerFaces(trialHouse(), 'ground'))).toBeGreaterThan(SCREEN_X)
    expect(reach(outerFaces(hung, 'ground'))).toBeLessThan(SCREEN_X - 1)
    expect(reach(outerFaces(hung, 'level-1'))).toBeGreaterThan(SCREEN_X)
  })
})

describe('outsideSide of the screen (SPEC H9)', () => {
  it('is the street side (+x), read on the first floor, where it has a room beside it', () => {
    const hung = screenHouse()
    const screen = screenOf(hung)
    // a -> b runs along +z, so its left side faces +x: the street.
    expect(screen.b.z).toBeGreaterThan(screen.a.z)
    expect(outsideSide(hung, screen)).toBe('left')
    expect(outsideSide(trialHouse(), screenOf(trialHouse()))).toBe('left')
  })

  it('is still null for a lone wall', () => {
    const doc = docWith({ lone: [0, 0, 4, 0] })
    doc.walls.lone.base = 2.3
    expect(outsideSide(doc, doc.walls.lone)).toBeNull()
  })
})

describe('heightProblem (SPEC H10)', () => {
  /** A wall standing on a 0.5 m platform on a 2.8 m ground, with a door from its bottom. */
  function raised() {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'door', 'w', 2)
    doc.walls.w.base = 0.5
    return { doc, wall: doc.walls.w, head: doc.openings.door.sill + doc.openings.door.height }
  }

  it("counts an opening's head up from the wall's bottom", () => {
    const { doc, wall, head } = raised()
    expect(heightProblem(doc, wall, 0.5 + head)).toBeNull()
    expect(heightProblem(doc, wall, head)).toBe(`A door reaches ${(0.5 + head).toFixed(1)} m; lower it first`)
  })

  it('refuses a top at or below the bottom', () => {
    const { doc, wall } = raised()
    delete doc.openings.door
    expect(heightProblem(doc, wall, 0.5)).toBe(WALL_NEEDS_HEIGHT)
    expect(heightProblem(doc, wall, 0.3)).toBe(WALL_NEEDS_HEIGHT)
    expect(heightProblem(doc, wall, 0.8)).toBeNull()
  })

  it('reads as before for a wall on the floor', () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'door', 'w', 2)
    const head = doc.openings.door.sill + doc.openings.door.height
    expect(heightProblem(doc, doc.walls.w, head)).toBeNull()
    expect(heightProblem(doc, doc.walls.w, head - 0.1)).toBe(`A door reaches ${head.toFixed(1)} m; lower it first`)
  })
})
