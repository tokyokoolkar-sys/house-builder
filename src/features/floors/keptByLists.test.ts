// v57 (letting go in time): what the walls' bodies, their rests, the rooms' slabs and the runs are worked out from is named
// (BODY_LISTS), and a change of anything else leaves them as they were. After any change they are what a house never asked before gives.
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { houseView } from '../../core/view'
import { levelRuns } from '../finishes/levelRuns'
import { newRoof } from '../roofs/room'
import { addOpening, at, wall } from '../walls/testDocs'
import { BODY_LISTS, bodiesRest, floorWallBodies, floorWallBodiesKey, standing, throughWallBodies, wallRests } from './besideWalls'
import { slabsRest } from './besideWindows'
import { drawnOf, levelSlabOutlines } from './fit'
import { wallLines } from './slabFaces'

const box = (x: number, z: number, w: number, d: number): Vec2[] => [at(x, z), at(x + w, z), at(x + w, z + d), at(x, z + d)]
const floor = (id: string, levelId: string, nodes: Vec2[]): FloorShape => ({ id, levelId, nodes, height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() })
const roof = (id: string, levelId: string, nodes: Vec2[], style: 'flat' | 'gable') =>
  newRoof(id, { nodes, bulges: nodes.map(() => 0) }, { levelId, style, pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: 0.2 })

/** Three storeys of two rooms, a terrace and a balcony with rounded corners by them, a column under the terrace, a window, two trees and a stair. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 }, { id: 'top', height: 2.6 })
  const lines = { n: [0, 0, 8, 0], e: [8, 0, 8, 5], s: [8, 5, 0, 5], w: [0, 5, 0, 0], mid: [4, 0, 4, 5] } as const
  for (const { id: levelId } of doc.levels) for (const [name, line] of Object.entries(lines)) doc.walls[`${levelId}-${name}`] = { ...wall(`${levelId}-${name}`, [...line]), levelId }
  doc.walls['up-far'] = { ...wall('up-far', [8, 5.1, 11, 5.1]), levelId: 'up' }
  addOpening(doc, 'window', 'ground-n', 2, 'windowTall')
  doc.floors.balcony = { ...floor('balcony', 'up', box(-3, 0, 3, 4)), smoothBlend: true }
  doc.roofs.terrace = { ...roof('terrace', 'ground', box(8, 0, 4, 5), 'flat'), smoothBlend: true }
  doc.roofs.ridge = roof('ridge', 'top', box(0, 0, 8, 5), 'gable')
  doc.columns.c = { id: 'c', levelId: 'ground', at: at(10, 5), section: 'round', width: 0.3, height: 2.8, finish: DEFAULT_FINISH.wall() } as HouseDoc['columns'][string]
  doc.columns.free = { ...doc.columns.c, id: 'free', at: at(-6, -3) }
  for (const [i, id] of ['tree', 'other'].entries()) doc.furniture[id] = { id, levelId: 'ground', kind: 'treeRound', at: at(-6, 2 + 3 * i), rotationDeg: 0, width: 2, depth: 2, height: 4, finish: DEFAULT_FINISH.wall() } as unknown as HouseDoc['furniture'][string]
  doc.stairs.s = { id: 's', levelId: 'ground', at: at(6, 4), dir: 3, width: 0.9, finish: DEFAULT_FINISH.stair() }
  return doc
}

const store = () => useHouse.getState()
const kept = (of: HouseDoc) => {
  const doc = houseView(of)
  return doc.levels.map(({ id }) => {
    const { walls, edges, own, wallFaces, owners } = levelRuns(doc, id)
    return {
      standing: standing(doc, id).map((one) => [one.wall.id, one.band]),
      bodies: floorWallBodies(doc, id),
      key: floorWallBodiesKey(doc, id),
      through: throughWallBodies(doc, id),
      slabs: levelSlabOutlines(doc, id),
      lines: wallLines(doc, id),
      drawn: Object.values(doc.floors).map((one) => drawnOf(doc, one)),
      runs: [walls.key, edges.key, [...own].map(([wallId, runs]) => [wallId, runs.key]), wallFaces, owners],
    }
  })
}
const read = (doc: HouseDoc) => JSON.stringify([kept(doc), [...wallRests(doc)]])

beforeEach(() => store().load(house()))

/** Every kind of part, changed in turn: whether anything asked for here is another for it. */
const STEPS: [what: string, changes: boolean, step: (d: HouseDoc) => void][] = [
  ['a tree', false, (d) => void (d.furniture.tree.width = 3)],
  ['one more', false, (d) => void (d.furniture.third = { ...structuredClone(d.furniture.tree), id: 'third' })],
  ['the pitch of a roof', false, (d) => void (d.roofs.ridge.pitchDeg = 40)],
  ['the column that holds up an edge of the terrace', true, (d) => void (d.columns.c.at = at(10, 3))],
  ['it gone', false, (d) => void delete d.columns.c],
  ['the terrace wider', true, (d) => void (d.roofs.terrace.nodes = box(8, 0, 4, 5.1))],
  ['it too low to lie in the floor', true, (d) => void (d.roofs.terrace.baseOffset = -0.6)],
  ['a wall moved', true, (d) => void (d.walls['up-mid'].a.x = d.walls['up-mid'].b.x = 5)],
  ['one of the storey below', true, (d) => void (d.walls['ground-mid'].a.x = d.walls['ground-mid'].b.x = 3)],
  ['a wall painted', false, (d) => void (d.walls['up-n'].finish.left = { kind: 'plaster', color: 'sage' } as never)],
  ['a wall hidden', true, (d) => void (d.walls['up-e'].hidden = true)],
  ['a wall through two storeys', true, (d) => void (d.walls['ground-w'].heightTo = 'up')],
  ['the window wider', true, (d) => void (d.openings.window.width += 0.2)],
  ['a door', true, (d) => void addOpening(d, 'door', 'up-s', 3)],
  ['the balcony longer', true, (d) => void (d.floors.balcony.nodes = box(-3, 0, 3, 5))],
  ['a void', true, (d) => void (d.voids.v = { id: 'v', levelId: 'up', nodes: box(5, 0, 2, 2), railing: false, railingFinish: DEFAULT_FINISH.steel() })],
  ['the stair moved', true, (d) => void (d.stairs.s.at = at(2, 4))],
  ['a floor of glass in a room', true, (d) => void (d.rooms.r = { id: 'r', levelId: 'up', at: at(1, 1), floor: DEFAULT_FINISH.floor('glass'), ceiling: DEFAULT_FINISH.wall() })],
  ['a storey higher', true, (d) => void (d.levels[0].height = 3.4)],
  ['a repeat of a wall', true, (d) => void (d.repeats.row = { id: 'row', members: [{ kind: 'wall', id: 'up-far' }], along: { x: 0, y: 0, z: 2 }, count: 3 })],
  ['its walls hidden', true, (d) => void (d.repeats.row.hidden = true)],
  // From here on nothing but the stairs and railings is left out (bodiesRest).
  ['a wall up to the roof', false, (d) => void (d.walls['top-mid'].toRoof = true)],
  ['the pitch under it', false, (d) => void (d.roofs.ridge.pitchDeg = 20)],
]

it('is what a house never asked before gives, whatever changed, undone and done again', () => {
  const held = (what: string) => {
    const now = read(store().doc)
    expect(now, what).toBe(read(structuredClone(store().doc)))
    return now
  }
  let was = held('loaded')
  for (const [what, changes, step] of STEPS) {
    store().commit(what, step)
    const now = held(what)
    expect(now !== was, what).toBe(changes)
    was = now
  }
  for (const [what] of STEPS) {
    store().undo()
    held(`undone: ${what}`)
  }
  for (const [what] of STEPS) {
    store().redo()
    held(`done again: ${what}`)
  }
})

describe('a change of what is not read', () => {
  const answers = () => {
    const { doc } = store()
    // On the ground there is no slab to ask about.
    return [bodiesRest(doc), slabsRest(doc), levelRuns(doc, 'ground'), ...['up', 'top'].flatMap((id) => [levelRuns(doc, id), levelSlabOutlines(doc, id), throughWallBodies(doc, id), wallLines(doc, id), standing(doc, id)])]
  }

  it('has nothing of it worked out again', () => {
    const was = answers()
    const rests = [...wallRests(store().doc)]
    for (const [what, step] of [
      ['a tree', (d) => void (d.furniture.tree.width = 3)],
      ['a column', (d) => void (d.columns.free.width = 0.31)],
      ['a pitch', (d) => void (d.roofs.ridge.pitchDeg = 40)],
      ['a dormer', (d) => void (d.roofs.ridge.dormers = [])],
    ] as [string, (d: HouseDoc) => void][]) {
      store().commit(what, step)
      answers().forEach((one, i) => expect(one, what).toBe(was[i]))
      ;[...wallRests(store().doc)].forEach(([id, left], i) => expect([id, left === rests[i][1]], what).toEqual([rests[i][0], true]))
    }
    // As a wall up to the roof follows it, there a pitch is read.
    store().commit('a wall up to the roof', (d) => void (d.walls['top-mid'].toRoof = true))
    const raised = bodiesRest(store().doc)
    store().commit('a pitch', (d) => void (d.roofs.ridge.pitchDeg = 20))
    expect(bodiesRest(store().doc)).not.toBe(raised)
  })

  it('leaves the runs of the other storeys as they were when a wall moves', () => {
    const runs = () => store().doc.levels.map(({ id }) => levelRuns(store().doc, id).walls)
    const was = runs()
    store().commit('a wall moved', (d) => void (d.walls['top-mid'].a.x = d.walls['top-mid'].b.x = 5))
    expect(runs().map((one, i) => one === was[i])).toEqual([true, true, false])
  })
})

it('reads nothing that is not named', () => {
  const others = ['stairs', 'railings', 'columns', 'furniture', 'shapes', 'followers', 'roomLabels'] as const
  expect(BODY_LISTS.filter((list) => (others as readonly string[]).includes(list))).toEqual([])
  const look = () => {
    throw new Error('looked at a list that is not named')
  }
  const of = house()
  // The terrace is drawn by more than is named here, by the columns under its edges: its outline is told besides (bodiesRest).
  of.roofs = {}
  // Not in a copy of the house (`{ ...doc, walls }`), so a look at the copy's throws too.
  const doc = Object.defineProperties(of, Object.fromEntries(others.map((list) => [list, { enumerable: false, get: look }])))
  for (const { id } of doc.levels) {
    standing(doc, id)
    throughWallBodies(doc, id)
    wallLines(doc, id)
    levelRuns(doc, id)
    levelSlabOutlines(doc, id)
  }
  expect(levelSlabOutlines(doc, 'up').length).toBeGreaterThan(0)
})
