// v39 (SPEC v39 rule 3): a void edge's bend caught by a curved wall's circle.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { Vec2, Wall } from '../../core/types'
import { arcLength, arcOf, pointAt, polyline } from '../walls/arc'
import { edgeOf } from '../roofs/outline'
import { addWall, at } from './testDocs'
import { bendWalls, CIRCLE_END_REACH, CIRCLE_MIDDLE_REACH, wallCircleBulge } from './voidBend'

const R = 2.5
/** A point on the circle of radius R about the origin, `degrees` round from +x. */
const turn = (degrees: number, r = R): Vec2 => at(r * Math.cos((degrees * Math.PI) / 180), r * Math.sin((degrees * Math.PI) / 180))

/** The north half of a ring of radius R: from (-R, 0) to (R, 0), bowed to -z. */
function northWall(): Wall {
  const doc = emptyDoc()
  addWall(doc, 'n', 'ground', at(-R, 0), at(R, 0)).walls.n.bulge = R
  return doc.walls.n
}
const radiusOf = (a: Vec2, b: Vec2, bulge: number) => arcOf({ a, b, bulge })!.radius
const distanceFromCentre = (p: Vec2) => Math.hypot(p.x, p.z)
/** Edge a→b bent by `bulge`. */
const edge = (a: Vec2, b: Vec2, bulge: number) => edgeOf([a, b], [bulge, 0], 0)

describe('a void edge bent along a curved wall', () => {
  const wall = northWall()
  const [a, b] = [turn(-40), turn(-120)]

  it('takes the wall’s circle when its ends lie on it and the bend comes near the wall', () => {
    const bulge = wallCircleBulge(a, b, turn(-80, R - 0.2), [wall])
    expect(bulge).not.toBeNull()
    expect(radiusOf(a, b, bulge!)).toBeCloseTo(R, 9)
    // The arc is the wall's own: its middle lies on the circle, at -80°.
    const arc = arcOf(edge(a, b, bulge!))!
    expect(arc.center.x).toBeCloseTo(0, 9)
    expect(arc.center.z).toBeCloseTo(0, 9)
  })

  it('takes it from outside the circle too, and not when the bend is too far from the wall', () => {
    expect(wallCircleBulge(a, b, turn(-80, R + 0.25), [wall])).not.toBeNull()
    expect(wallCircleBulge(a, b, turn(-80, R + CIRCLE_MIDDLE_REACH + 0.05), [wall])).toBeNull()
    expect(wallCircleBulge(a, b, turn(-80, R - 0.6), [wall])).toBeNull()
  })

  it('needs both ends near the circle', () => {
    const inside = turn(-40, R - CIRCLE_END_REACH - 0.02)
    expect(wallCircleBulge(inside, b, turn(-80), [wall])).toBeNull()
    const near = turn(-40, R - CIRCLE_END_REACH + 0.02)
    const bulge = wallCircleBulge(near, b, turn(-80), [wall])
    expect(bulge).not.toBeNull()
  })

  it('with its ends off the circle, lays its middle on the wall and keeps the rest about as near (the review’s 150° edge)', () => {
    // Ends 8 cm inside, 150° apart: an arc of the wall's radius through them would stand 26 cm off the wall mid-way.
    const [p, q] = [turn(-15, R - 0.08), turn(-165, R - 0.08)]
    const bulge = wallCircleBulge(p, q, turn(-90, R - 0.1), [wall])!
    const curve = edge(p, q, bulge)
    expect(distanceFromCentre(pointAt(curve, arcLength(curve) / 2))).toBeCloseTo(R, 9)
    for (const point of polyline(curve)) expect(R - distanceFromCentre(point)).toBeLessThan(0.085)
    // From outside the circle the same.
    const [s, t] = [turn(-15, R + 0.08), turn(-165, R + 0.08)]
    const out = edge(s, t, wallCircleBulge(s, t, turn(-90, R + 0.1), [wall])!)
    expect(distanceFromCentre(pointAt(out, arcLength(out) / 2))).toBeCloseTo(R, 9)
    for (const point of polyline(out)) expect(distanceFromCentre(point) - R).toBeLessThan(0.085)
  })

  it('lands on the circle from either side of it, and never past a half circle', () => {
    // A short edge, the pointer 20 cm inside the circle and so on the centre's side of the chord: the bend still takes
    // the wall's arc, 3.8 cm out.
    const [p, q] = [turn(-80), turn(-100)]
    const bulge = wallCircleBulge(p, q, turn(-90, R - 0.2), [wall])!
    expect(radiusOf(p, q, bulge)).toBeCloseTo(R, 9)
    expect(arcOf(edge(p, q, bulge))!.center.z).toBeCloseTo(0, 9)
    // The whole half circle: the chord is the diameter, the bend R; and ends a hair to the open side are capped there.
    expect(Math.abs(wallCircleBulge(at(-R, 0), at(R, 0), turn(-90, R - 0.1), [wall])!)).toBeCloseTo(R, 9)
    expect(Math.abs(wallCircleBulge(at(-R, 0.03), at(R, 0.03), turn(-90, R - 0.1), [wall])!)).toBeCloseTo(R, 9)
  })

  it('ignores straight walls, and picks the wall the bend comes nearest', () => {
    const doc = emptyDoc()
    addWall(doc, 's', 'ground', at(-R, -1), at(R, -1))
    expect(wallCircleBulge(a, b, turn(-80), [doc.walls.s])).toBeNull()
    // A wider circle through the same two ends, bowed farther out.
    const wide = { ...wall, id: 'w', a, b, bulge: -0.9 }
    const bulge = wallCircleBulge(a, b, turn(-80, R + 0.25), [wall, wide])
    expect(radiusOf(a, b, bulge!)).toBeCloseTo(radiusOf(a, b, -0.9), 9)
    expect(radiusOf(a, b, wallCircleBulge(a, b, turn(-80, R), [wide, wall])!)).toBeCloseTo(R, 9)
  })

  it('looks at the walls of the void’s level and the level below only', () => {
    const doc = emptyDoc()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'l1', height: 3 },
      { id: 'l2', height: 3 },
    ]
    for (const levelId of ['ground', 'l1', 'l2']) addWall(doc, levelId, levelId, at(-R, 0), at(R, 0))
    expect(bendWalls(doc, 'l1').map((w) => w.id).sort()).toEqual(['ground', 'l1'])
    // A wall of the ground rising through level 1 is listed once.
    doc.walls.ground.heightTo = 'l1'
    expect(bendWalls(doc, 'l1').map((w) => w.id).sort()).toEqual(['ground', 'l1'])
    expect(bendWalls(doc, 'ground').map((w) => w.id)).toEqual(['ground'])
  })
})
