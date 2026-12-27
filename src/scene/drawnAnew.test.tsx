// v55: a change of stairs or railings keeps every other object of the house (core/untouched.ts), so what is worked out or drawn by
// object may be kept too long. After each change of a row that touches all sorts of lists, the whole house as drawn, mesh by mesh,
// and what is worked out from it is what a house loaded anew gives.
import { act, createElement } from 'react'
import { InstancedMesh, Line, Mesh, type BufferAttribute, type InterleavedBufferAttribute, type Material, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../core/constants'
import { emptyDoc } from '../core/doc'
import { DEFAULT_FINISH } from '../core/finishes'
import { useHouse } from '../core/store'
import type { HouseDoc, Opening, Railing, Stair, Vec2, Wall } from '../core/types'
import { useUI } from '../core/ui'
import { houseView } from '../core/view'
import { wrapDrawOf } from '../features/facade/wrap/wrapLayout'
import { levelRuns } from '../features/finishes/levelRuns'
import { floorWallBodies, throughWallBodies, wallRests } from '../features/floors/besideWalls'
import { floorCuts, levelSlabOutlines, patchSlabs } from '../features/floors/fit'
import { drawnOutline } from '../features/floors/flush'
import { glassRoom, slabHoles, slabOutline, tallInto } from '../features/floors/slab'
import { clashesOf } from '../features/furniture/clashes'
import { cornerCuts, openCornerEnds } from '../features/openings/corner'
import { openingLine } from '../features/openings/runLine'
import { carriersOn, holesOn } from '../features/openings/runs'
import { standingProblems } from '../features/openings/stand'
import { shownSurfaces } from '../features/shapes/knife/surfaces'
import { stairEndWarnings } from '../features/stairs/stairClearance'
import { openSides } from '../features/stairs/openSides'
import { stairProblem } from '../features/stairs/stairRules'
import { stairSite } from '../features/stairStyles/layout'
import { stairRuns } from '../features/voids/railing'
import { freeAtTop, wallBands } from '../features/walls/joins'
import { skinSide } from '../features/walls/thickness'
import { roomsFor } from '../features/walls/useRooms'
import { mountScene, type Rig } from '../features/walls/testRig'
import { allFeatures } from '../hud/tools'
import { cutPrisms } from './walk/cuts'
import { walkWorld } from './walk/walker'

const at = (x: number, z: number): Vec2 => ({ x, z })
const plaster = { kind: 'plaster', color: 'chalk' } as const
const white = { kind: 'painted', color: '#ffffff' } as const

const wall = (id: string, levelId: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall => ({ id, levelId, a, b, bulge: 0, finish: { left: plaster, right: plaster }, ...patch })
const opening = (id: string, wallId: string, offset: number, patch: Partial<Opening> = {}): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: white,
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  ...patch,
})
const railing = (id: string, levelId: string, nodes: Vec2[], patch: Partial<Railing> = {}): Railing => ({ id, levelId, nodes, kind: 'solid', height: 1, finish: white, ...patch })

/** Two storeys with one of everything that has to do with stairs and railings, or lies beside them. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  const corners = [at(-6, -5), at(6, -5), at(6, 5), at(-6, 5)]
  for (const levelId of ['ground', 'up']) corners.forEach((a, i) => (doc.walls[`${levelId}${i}`] = wall(`${levelId}${i}`, levelId, a, corners[(i + 1) % 4])))
  doc.walls.inner = wall('inner', 'ground', at(2, -5), at(2, 5))
  doc.walls.low = wall('low', 'ground', at(-6, 2), at(2, 2), { low: 1 })
  doc.walls.hidden = wall('hidden', 'up', at(3, -5), at(3, 5), { hidden: true })
  // a corner window, a door and a bare hole
  doc.openings.west = opening('west', 'ground0', 12 - 0.6, { width: 1.2, height: 1.2, sill: 1 })
  doc.openings.south = opening('south', 'ground1', 0.6, { width: 1.2, height: 1.2, sill: 1 })
  doc.openings.door = opening('door', 'inner', 5, OPENING_PRESETS.door)
  doc.openings.hole = opening('hole', 'ground3', 7, { ...OPENING_PRESETS.windowSmall, fill: 'none' })
  doc.floors.platform = { id: 'platform', levelId: 'ground', nodes: [at(3, 1), at(5, 1), at(5, 4), at(3, 4)], height: 0.6, finish: DEFAULT_FINISH.floor(), sideFinish: plaster }
  doc.floors.terrace = { id: 'terrace', levelId: 'ground', nodes: [at(-11, -4), at(-7, -4), at(-7, 0), at(-11, 0)], height: 0.4, finish: DEFAULT_FINISH.floor(), sideFinish: plaster }
  doc.floors.balcony = { id: 'balcony', levelId: 'up', nodes: [at(-6, 5), at(2, 5), at(2, 8), at(-6, 8)], height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: plaster }
  doc.voids.well = { id: 'well', levelId: 'up', nodes: [at(-5, 2.6), at(-2, 2.6), at(-2, 4.4), at(-5, 4.4)], railing: true, railingFinish: white }
  doc.columns.post = { id: 'post', levelId: 'ground', at: at(-3, 0.5), section: 'square', width: 0.3, height: 3, finish: white }
  doc.stairs.bent = { id: 'bent', levelId: 'ground', at: at(-5, -3), dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair(), bends: [{ steps: 6, turn: 'right' }], railing: true, handrail: 'auto', style: 'steelWood' }
  doc.stairs.small = { id: 'small', levelId: 'ground', at: at(1, 3.5), dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair(), climb: 0.6 }
  doc.railings.solid = railing('solid', 'up', [at(-1, -4), at(-1, 1), at(1, 1)])
  doc.railings.onEdge = railing('onEdge', 'ground', [at(3, 1), at(5, 1)], { kind: 'bars', base: 0.6, along: { kind: 'floor', id: 'platform', edge: 0 } })
  doc.railings.outside = railing('outside', 'up', [at(-6, 8), at(2, 8)], { kind: 'glass' })
  doc.furniture.chair = { id: 'chair', kind: 'chair', levelId: 'ground', at: at(-4.5, 1), rotation: 0, width: 0.5, depth: 0.5, height: 0.9, finish: white } as unknown as HouseDoc['furniture'][string]
  // a screen that follows the terrace
  doc.followers = { F: { id: 'F', source: 'terrace', pair: 'floor-facade', setIn: 0 } }
  return doc
}

/** The same with a row of copies of a wall, a railing and a stair, out on the lot. */
function repeated(): HouseDoc {
  const doc = house()
  doc.walls.fence = wall('fence', 'ground', at(9, -8), at(9, -6))
  doc.openings.gate = opening('gate', 'fence', 1, { ...OPENING_PRESETS.windowSmall, width: 0.6, fill: 'none' })
  doc.railings.rail = railing('rail', 'ground', [at(9.5, -8), at(10.5, -8)])
  doc.stairs.steps = { id: 'steps', levelId: 'ground', at: at(9, -10), dir: 0, width: 0.9, finish: DEFAULT_FINISH.stair(), climb: 0.6 }
  doc.repeats.row = { id: 'row', members: [{ kind: 'wall', id: 'fence' }, { kind: 'railing', id: 'rail' }, { kind: 'stair', id: 'steps' }], along: at3(0, 4), count: 3 }
  return doc
}
const at3 = (x: number, z: number) => ({ x, y: 0, z })

const round = (n: number) => Math.round(n * 1e4) / 1e4 + 0
function numbers(attribute: BufferAttribute | InterleavedBufferAttribute | null | undefined): string {
  if (!attribute) return '-'
  let sum = 7
  const { array, count } = attribute
  for (let i = 0; i < array.length; i++) sum = (Math.imul(sum, 31) + Math.round(array[i] * 1e4)) | 0
  return `${count}#${sum}`
}
const look = (material: Material | Material[]): string =>
  [material]
    .flat()
    .map((m) => [m.type, m.name, 'color' in m ? JSON.stringify(m.color) : '', m.opacity, m.visible].join())
    .join('+')

/** Every mesh and line that is shown: where it stands, its geometry's numbers, its material. */
function drawn(rig: Rig): string[] {
  const shown = (o: Object3D): boolean => o.visible && (!o.parent || shown(o.parent))
  return rig
    .find((o): o is Mesh | Line => o instanceof Mesh || o instanceof Line)
    .filter(shown)
    .map((o) =>
      [
        o.type,
        o.matrixWorld.elements.map(round).join(),
        ...['position', 'normal', 'uv', 'color'].map((name) => numbers(o.geometry.getAttribute(name))),
        numbers(o.geometry.index),
        look(o.material),
        o instanceof InstancedMesh ? `${o.count}:${numbers(o.instanceMatrix)}` : '',
        JSON.stringify(o.userData),
      ].join(' '),
    )
    .sort()
}

/** The scene once nothing more is on its way: a screen's pattern is made after the house is drawn. */
async function atRest(rig: Rig): Promise<string[]> {
  let last = ''
  for (let same = 0, tries = 0; same < 3 && tries < 200; tries++) {
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))))
    await rig.frame()
    const now = drawn(rig).join('\n')
    same = now === last ? same + 1 : 0
    last = now
  }
  return last.split('\n')
}

/** Maps and sets as lists, so that they compare; a line's functions are left out, its numbers are not. */
const said = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value, (_key, one: unknown) => (one instanceof Map ? ['map', ...one] : one instanceof Set ? ['set', ...one] : one)) ?? 'null')

/** What is worked out from a house and kept, by house, by list or by thing. */
function answers(doc: HouseDoc): Record<string, unknown> {
  const view = houseView(doc)
  const all = <T extends { id: string }, R>(list: Record<string, T>, make: (item: T) => R) => Object.values(list).map((item) => [item.id, make(item)])
  const perLevel = <R,>(make: (levelId: string) => R) => doc.levels.map(({ id }) => make(id))
  return {
    view,
    rooms: perLevel((id) => roomsFor(doc, id)),
    bands: perLevel((id) => wallBands(view, id)),
    freeTops: freeAtTop(view),
    skin: all(view.walls, (w) => skinSide(view, w)),
    rests: wallRests(view),
    bodies: perLevel((id) => [floorWallBodies(view, id), throughWallBodies(view, id)]),
    slabs: perLevel((id) => [levelSlabOutlines(doc, id), slabHoles(view, id), roomsFor(doc, id).map((room) => slabOutline(room.polygon, tallInto(doc, id), room.wallIds.map((w) => doc.walls[w]), glassRoom(doc, id, room)))]),
    floors: all(view.floors, (f) => [patchSlabs(doc, f), floorCuts(doc, f), drawnOutline(view, f)]),
    runs: perLevel((id) => levelRuns(view, id)),
    corners: [cornerCuts(view), openCornerEnds(view)],
    holes: [holesOn(view), carriersOn(view), standingProblems(view)],
    lines: all(view.openings, (o) => openingLine(view, o)),
    wraps: all(view.walls, (w) => [wrapDrawOf(view, w.id, 'left'), wrapDrawOf(view, w.id, 'right')]),
    clashes: perLevel((id) => clashesOf(doc, id)),
    surfaces: perLevel((id) => shownSurfaces(doc, id)),
    stairs: all(view.stairs, (s: Stair) => [stairProblem(doc, s), stairSite(view, s), stairRuns(view, s), openSides(view, s), stairEndWarnings(doc, s)]),
    walk: [cutPrisms(doc), walkWorld(doc)],
  }
}

type Step = [what: string, change: ((doc: HouseDoc) => void) | 'undo' | 'redo' | 'load']
const STEPS: Step[] = [
  ['a stair’s colour', (d) => void (d.stairs.bent.finish = { kind: 'wood', color: '#5a3a22' })],
  ['a stair wider', (d) => void (d.stairs.bent.width = 1.1)],
  ['undone', 'undo'],
  ['done again', 'redo'],
  ['a stair under another part of the floor', (d) => void (d.stairs.bent.at = at(-5, -1.5))],
  ['a stair turned', (d) => void (d.stairs.bent.bends = [{ steps: 5, turn: 'left' }])],
  ['a wall that carried a railing', (d) => void (d.walls.ground1.thickness = 0.4)],
  ['a stair’s style after a wall', (d) => void (d.stairs.bent.style = 'glass')],
  ['a railing on the floor moved', (d) => void (d.railings.solid.nodes = [at(-0.5, -4), at(-0.5, 0), at(1.5, 0)])],
  ['undone after a railing', 'undo'],
  ['a railing against a wall', (d) => void (d.railings.solid.nodes = [at(-6, 0), at(-3, 0)])],
  ['a railing low and hidden', (d) => void Object.assign(d.railings.solid, { height: 0.6, hidden: true })],
  ['a platform with its railing and its stair', (d) => void (d.floors.platform.nodes = [at(3, 0.5), at(5.4, 0.5), at(5.4, 4), at(3, 4)])],
  ['the stair on it', (d) => void (d.stairs.small.width = 1.2)],
  ['the terrace a screen follows', (d) => void (d.floors.terrace.nodes[2] = at(-7, 1))],
  ['a railing gone', (d) => void delete d.railings.outside],
  ['a door along its wall', (d) => void (d.openings.door.offset = 3.4)],
  ['a stair gone', (d) => void delete d.stairs.bent],
  ['the stair back', 'undo'],
  ['the door back', 'undo'],
  ['the door moved again', 'redo'],
  ['loaded', 'load'],
  ['a stair lower than the floor above', (d) => void (d.stairs.bent.climb = 1.5)],
  ['a column', (d) => void (d.columns.post.at = at(-3, -1))],
  ['a second stair', (d) => void (d.stairs.second = { ...structuredClone(d.stairs.bent), id: 'second', at: at(-4, 4), dir: 0, bends: [] })],
]

const layers = () => createElement('group', null, ...allFeatures.map(({ Layer }, i) => createElement(Layer, { key: i })))
let rig: Rig | null = null

beforeEach(() => {
  useUI.setState({ tool: 'select', selection: null, selected: [], toasts: [], activeLevelId: 'up', cameraMode: 'orbit' })
})
afterEach(async () => {
  await rig?.unmount()
  rig = null
})

interface Seen {
  what: string
  doc: HouseDoc
  drawn: string[]
  answers: unknown
}

describe.each([
  ['a house', house],
  ['a house with a repeat', repeated],
])('%s after each change', (_name, build) => {
  it('is drawn, and worked out, as one loaded anew', { timeout: 120_000 }, async () => {
    useHouse.getState().load(build())
    // A change that says nothing has the followers make their things.
    useHouse.getState().commit('Settle', (d) => void (d.columns.post.width = 0.31))
    expect(Object.values(useHouse.getState().doc.railings).some((r) => r.follower)).toBe(true)
    // One scene lives through the whole row, so whatever it keeps from before is there to be wrong.
    rig = await mountScene(layers())
    const seen: Seen[] = []
    for (const [what, change] of STEPS) {
      const { doc: before, undo, redo, load, commit } = useHouse.getState()
      await act(async () => {
        if (change === 'undo') undo()
        else if (change === 'redo') redo()
        else if (change === 'load') load(before)
        else commit(what, change)
      })
      const { doc } = useHouse.getState()
      expect(doc, what).not.toBe(before)
      seen.push({ what, doc, drawn: await atRest(rig), answers: said(answers(doc)) })
    }
    await rig.unmount()
    rig = null
    for (const { what, doc, ...now } of seen) {
      useHouse.getState().load(doc)
      const fresh = await mountScene(layers())
      const found = { drawn: await atRest(fresh), answers: said(answers(structuredClone(doc))) }
      await fresh.unmount()
      expect(now.answers, what).toEqual(found.answers)
      expect(now.drawn, what).toEqual(found.drawn)
      expect(now.drawn.length, what).toBeGreaterThan(50)
    }
  })
})
