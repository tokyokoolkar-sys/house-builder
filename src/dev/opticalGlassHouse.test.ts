// The optical-glass reference house (SPEC v24 24e): the Optical Glass House (Hiroshima, 2012) from the coordinate table in
// reference/optical-glass-house.md, with its glass-block street screen hung from 2.3 m to the top of the house.
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STEP_UP } from '../core/constants'
import { hangsOver, levelBase, wallTop } from '../core/levels'
import { docText, parseDoc } from '../core/save'
import type { Id, Vec2 } from '../core/types'
import { specProblem } from '../features/openings/placement'
import { stairEndWarnings } from '../features/stairs/stairClearance'
import { roomArea } from '../features/rooms/roomArea'
import { roomAt } from '../features/rooms/roomFinish'
import { stairProblem } from '../features/stairs/stairRules'
import type { Room } from '../features/walls/rooms'
import { roomsFor } from '../features/walls/useRooms'
import { stairRuns } from '../features/voids/railing'
import { heightAt, standAt, walkWorld } from '../scene/walk/walker'
import { referenceHouses } from './referenceHouses'

/** A point of the note's table (x from the back wall to the street, z from the entrance side) on the plan. */
const P = (x: number, z: number): Vec2 => ({ x: x - 11.5, z: z - 4.45 })

describe('the optical-glass reference house', () => {
  const doc = referenceHouses()['optical-glass']
  const [ground, one, two] = doc.levels.map((level) => level.id)
  const screen = Object.values(doc.walls).find((wall) => wall.levelId === ground && wall.a.x === 11.5 && wall.b.x === 11.5)!
  const labelled = (levelId: Id, name: string): Room => {
    const label = Object.values(doc.roomLabels).find((l) => l.levelId === levelId && l.name === name)
    expect(label, name).toBeDefined()
    const room = roomAt(roomsFor(doc, levelId), label!.at)
    expect(room, name).toBeDefined()
    return room!
  }
  const area = (room: Room) => roomArea(room, room.wallIds.map((id) => doc.walls[id]))

  it('comes last, so the older ids stay', () => {
    expect(Object.keys(referenceHouses()).at(-2)).toBe('optical-glass')
  })

  it('is built the same every time, saves and reads back to the same text, and is the file in reference/ read back', () => {
    expect(docText(referenceHouses()['optical-glass'], 2)).toBe(docText(doc, 2))
    const parsed = parseDoc(docText(doc, 2))
    if (parsed instanceof Error) throw parsed
    expect(parsed).toEqual(doc)
    // The reader writes its keys in its own order, so the texts are compared as data.
    expect(JSON.parse(docText(parsed, 2))).toEqual(JSON.parse(docText(doc, 2)))
    // The file, as it is, is this house saved as version 20 (the save is version 21 since v34).
    const file = readFileSync(new URL('../../reference/optical-glass.json', import.meta.url), 'utf8')
    expect(JSON.parse(file)).toEqual({ ...JSON.parse(docText(doc, 2)), version: 20 })
    // And read, it is this house.
    const saved = parseDoc(file)
    if (saved instanceof Error) throw saved
    expect(JSON.parse(docText(saved, 2))).toEqual(JSON.parse(docText(doc, 2)))
  })

  it('stands on its Hiroshima lot with the street on the right', () => {
    expect(doc.lot).toEqual({ w: 23.5, d: 10.5 })
    expect(doc.site).toEqual({ latitude: 34.4, north: 339, context: { streets: ['right'], seed: 2012, wind: 0 } })
  })

  it('has three levels at 0, 3.5 and 7.0 m with no stored bases, 10.9 m to the top', () => {
    expect(doc.levels.map((level) => level.height)).toEqual([3.3, 3.3, 3.9])
    expect(doc.levels.every((level) => level.base === undefined)).toBe(true)
    expect(doc.levels.map((level) => levelBase(doc, level.id))).toEqual([0, 3.5, 7])
  })

  it('hangs the screen from 2.3 m to 10.9 m over the ground, one wall with one glass-block opening filling it', () => {
    expect(screen.base).toBe(2.3)
    expect(screen.heightTo).toBe(two)
    expect(levelBase(doc, ground) + screen.base!).toBe(2.3)
    expect(wallTop(doc, screen)).toBe(10.9)
    expect(hangsOver(doc, screen, ground)).toBe(true)
    expect(hangsOver(doc, screen, one)).toBe(false)
    // No other wall on that line, on any level.
    expect(Object.values(doc.walls).filter((wall) => wall.a.x === 11.5 && wall.b.x === 11.5)).toEqual([screen])
    const [glass, ...others] = Object.values(doc.openings).filter((o) => o.wallId === screen.id)
    expect(others).toEqual([])
    expect(glass).toMatchObject({ fill: 'glass', width: 8.6, height: 8.6, sill: 0, style: 'modern' })
    expect(glass.glass).toEqual({ pattern: 'blocks', size: 0.03, tint: 'clear', roughness: 0, block: { w: 0.235, h: 0.05, joint: 0.006 } })
    expect(specProblem(doc, screen.id, glass, glass.offset, glass.id)).toBeNull()
  })

  it('puts the 5.4 m garage door in the car room wall at x = 22.0, behind the screen', () => {
    const garage = Object.values(doc.openings).find((o) => o.fill === 'doubleDoor')!
    expect(garage).toMatchObject({ width: 5.4, height: 2.2 })
    const wall = doc.walls[garage.wallId]
    expect([wall.a.x, wall.b.x]).toEqual([10.5, 10.5])
  })

  it('closes every named space of the ground as a room, and none in the porch under the screen', () => {
    for (const name of ['S.monadelpha garden', 'Tatami room', 'Lift', 'Hall', 'Entrance', 'Corridor', 'Hobby room', 'WC, washroom, bathroom', 'Bedroom', 'Shoe room, walk-in closet', 'Car room', 'Store']) {
      labelled(ground, name)
    }
    expect(roomAt(roomsFor(doc, ground), P(21.75, 1.45))).toBeUndefined()
    expect(roomsFor(doc, ground)).toHaveLength(12)
  })

  it('closes the court on level 1 as a lawn room (the screen bounds it there), and its skylight is a void under glass', () => {
    for (const name of ['S.monadelpha garden', 'Ivy garden', 'Store', 'Lift', 'Kitchen, dining and living']) labelled(one, name)
    const court = labelled(one, 'Iroha Momiji garden court')
    expect(court.wallIds).toContain(screen.id)
    const finish = Object.values(doc.rooms).find((r) => r.levelId === one && roomAt([court], r.at))
    expect(finish?.floor.kind).toBe('lawn')
    // No drawn lawn anywhere: the only drawn floor is the skylight's glass, over its void.
    const floors = Object.values(doc.floors)
    expect(floors.map((f) => [f.levelId, f.finish.kind])).toEqual([[one, 'glass']])
    expect(Object.values(doc.voids).some((v) => v.levelId === one && JSON.stringify(v.nodes) === JSON.stringify(floors[0].nodes))).toBe(true)
  })

  it('closes the rooms of level 2, the court open to the sky through a void, the Olive court in lawn without a roof', () => {
    for (const name of ["Children's room 1", 'Lift', 'Stair and corridor', "Children's room 2", 'Washroom and bathroom', 'Laundry, sauna', 'WC and closet', 'Main bedroom']) {
      labelled(two, name)
    }
    const court = labelled(two, 'Court')
    const courtVoid = Object.values(doc.voids).find((v) => v.levelId === two && v.nodes.every((p) => p.x > 4.7))
    expect(courtVoid).toBeDefined()
    expect(area(court)).toBeGreaterThan(55)
    const olive = labelled(two, 'Olive court')
    expect(Object.values(doc.rooms).find((r) => r.levelId === two && roomAt([olive], r.at))?.floor.kind).toBe('lawn')
    const [roof] = Object.values(doc.roofs)
    expect(Object.values(doc.roofs)).toHaveLength(1)
    expect(roof.style).toBe('flat')
    expect(roof.nodes).toHaveLength(6)
  })

  it('has an interior of 330 to 410 m², the courts, gardens and lift shaft left out (published 363.5 to 385)', () => {
    const outside: [Id, string][] = [
      [ground, 'S.monadelpha garden'],
      [ground, 'Lift'],
      [one, 'S.monadelpha garden'],
      [one, 'Ivy garden'],
      [one, 'Lift'],
      [one, 'Iroha Momiji garden court'],
      [two, 'Olive court'],
      [two, 'Lift'],
      [two, 'Court'],
    ]
    const left = new Set(outside.map(([levelId, name]) => labelled(levelId, name)))
    const perLevel = doc.levels.map((level) => roomsFor(doc, level.id).filter((room) => !left.has(room)).reduce((sum, room) => sum + area(room), 0))
    const total = perLevel.reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThan(330)
    expect(total).toBeLessThan(410)
  })

  it('stacks both U stairs on one spot, 0.9 m wide, facing east, both with railings, with no problem', () => {
    const stairs = Object.values(doc.stairs)
    expect(stairs.map((s) => [s.levelId, s.kind, s.width, s.dir, s.turn, s.railing, s.at])).toEqual([
      [ground, 'u', 0.9, 2, 'left', true, { x: -0.35, z: -3.85 }],
      [one, 'u', 0.9, 2, 'left', true, { x: -0.35, z: -3.85 }],
    ])
    for (const stair of stairs) expect(stairProblem(doc, stair)).toBeNull()
  })

  it('gives no stair-end warning for either stair: the shared clearance rule (V10-V15) passes both feet and tops', () => {
    const stairs = Object.values(doc.stairs)
    expect(stairs).toHaveLength(2)
    for (const stair of stairs) expect(stairEndWarnings(doc, stair), stair.levelId).toEqual([])
  })

  it('railings the ground stair on its free edges only: the store walls and the lift wall stop its runs, and none stands on the upper stair\'s foot', () => {
    const stair = Object.values(doc.stairs).find((s) => s.levelId === ground)!
    // Table coordinates, two decimals: x from the back wall, z from the entrance side.
    const T = (p: Vec2): [number, number] => [Math.round((p.x + 11.5) * 100) / 100, Math.round((p.z + 4.45) * 100) / 100]
    expect(stairRuns(doc, stair).map(([a, b]) => [T(a), T(b)])).toEqual([
      [[7.73, 0.15], [7.73, 1.35]],
      [[7.73, 1.95], [11.15, 1.95]],
      [[11.15, 0.15], [7.73, 0.15]],
    ])
  })

  it('has no opening with a problem', () => {
    for (const o of Object.values(doc.openings)) expect(specProblem(doc, o.wallId, o, o.offset, o.id), o.id).toBeNull()
  })

  it('lets the walker stand on each floor and on the skylight glass', () => {
    const world = walkWorld(doc)
    for (const [levelId, point] of [
      [ground, P(4.5, 6.55)],
      [one, P(9, 6.3)],
      [two, P(10, 3.5)],
    ] as const) {
      const base = levelBase(doc, levelId)
      expect(standAt(world, point, base + STEP_UP)!.position.y).toBeCloseTo(base, 6)
    }
    // The skylight: glass over a void, so the entrance below shows through and one still stands at the court's floor.
    const skylight = P(18.1, 1.5)
    expect(heightAt(world, skylight.x, skylight.z, Infinity)).toBeCloseTo(3.5, 6)
    expect(standAt(world, skylight, 3.5 + STEP_UP)!.position.y).toBeCloseTo(3.5, 6)
  })
})
