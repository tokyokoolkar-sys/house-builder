// SPEC v8.1 Q5, Q11: one finish for the edge of the slab a level stands on; v56 (SPEC v56 rule 4): the brush paints one slab's.
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SITE } from '../../core/constants'
import { resetSlabEdge, setPartColor, setPartKind } from '../../core/finishEdit'
import { extractGroup, insertClip } from '../../core/group'
import { deleteLevel } from '../../core/levels'
import { pickOf } from '../../core/pick'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { HouseDoc, Wall, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { paintStroke, partLabel, targetAt, type Brush } from '../paint/brush'
import { useBrush } from '../paint/brushStore'
import { PaintLayer } from '../paint/PaintTool'
import { pickUp } from '../paint/stroke'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { roomsFor } from '../walls/useRooms'
import { FloorsLayer } from './FloorsLayer'
import { slabEdgeFor } from './materials'
import { levelSlabEdgePart } from './slabEdge'
import { SlabEdgeRow } from './SlabEdgeRow'

const BRICK: WallFinish = { kind: 'brick', color: 'sky' }
const WOOD: WallFinish = { kind: 'wood', color: 'olive' }
const CHALK: WallFinish = { kind: 'plaster', color: 'chalk' }
const stone: Brush = { family: 'wall', kind: 'stone', color: 'sage', colourOnly: false }

/** Two 4 x 4 m rooms side by side (west, east) on each of three levels; the ground ceilings are brick and wood. */
function house(): HouseDoc {
  const lines: [number, number, number, number][] = [
    [-4, -2, 0, -2],
    [0, -2, 4, -2],
    [4, -2, 4, 2],
    [4, 2, 0, 2],
    [0, 2, -4, 2],
    [-4, 2, -4, -2],
    [0, -2, 0, 2],
  ]
  const doc = docWith({})
  doc.levels = ['ground', 'l1', 'l2'].map((id) => ({ id, height: 3 }))
  for (const { id: levelId } of doc.levels) {
    lines.forEach(([ax, az, bx, bz], i) => {
      const wall: Wall = { id: `${levelId}-${i}`, levelId, a: { x: ax, z: az }, b: { x: bx, z: bz }, bulge: 0, finish: { left: CHALK, right: CHALK } }
      doc.walls[wall.id] = wall
    })
  }
  const pin = (id: string, x: number, ceiling: WallFinish) =>
    (doc.rooms[id] = { id, levelId: 'ground', at: { x, z: 0 }, floor: { kind: 'oak', color: '#be9060' }, ceiling })
  pin('west', -2, BRICK)
  pin('east', 2, WOOD)
  return doc
}

const doc = () => useHouse.getState().doc
const level = (id: string) => doc().levels.find((one) => one.id === id)!
const labels = () => useHouse.getState().past.map((entry) => entry.label)
/** v56: what the rooms' own edges wear, west to east; the ones with none left out */
const own = () =>
  Object.values(doc().rooms)
    .filter((room) => room.edge)
    .sort((p, q) => p.at.x - q.at.x)
    .map((room) => room.edge)

/** The brush's target on the slab piece of the level's room at x; the hit point is out on the edge, in no room. */
function edge(levelId: string, x: number) {
  const room = roomsFor(doc(), levelId).find((one) => Math.sign(one.polygon.reduce((sum, p) => sum + p.x, 0)) === Math.sign(x))!
  return targetAt(doc(), { room: { levelId, id: room.id } }, 'slabEdge', { x, z: 2.2 })!
}

beforeEach(() => useHouse.getState().load(house()))

describe('the save', () => {
  const parse = (value: unknown) => parseDoc(JSON.stringify(value))

  it('leaves a house without the field exactly as it was', () => {
    const read = parse(house()) as HouseDoc
    // v19: read back as version 16 (v21 adds the site), on the 24 m lot.
    expect(read).toEqual({ ...house(), version: 37, railings: {}, furniture: {}, roomLabels: {}, lot: { w: 24, d: 24 }, site: DEFAULT_SITE })
    expect(read.version).toBe(37)
    for (const one of read.levels) expect(Object.hasOwn(one, 'slabEdge')).toBe(false)
  })

  it('reads an upper level edge, and drops one on the ground', () => {
    const raw = house()
    raw.levels[0].slabEdge = BRICK
    raw.levels[1].slabEdge = WOOD
    const read = parse(raw) as HouseDoc
    expect(read.levels.map((one) => one.slabEdge)).toEqual([undefined, WOOD, undefined])
    expect(Object.hasOwn(read.levels[0], 'slabEdge')).toBe(false)
  })

  it('refuses one that is no wall finish', () => {
    const raw = house()
    raw.levels[1].slabEdge = { kind: 'oak', color: 'sage' } as never
    expect((parse(raw) as Error).message).toContain('levels.1.slabEdge.kind')
  })
})

describe('the brush', () => {
  it('names the slab, and is nothing on the ground', () => {
    expect(partLabel(doc(), edge('l1', -2))).toBe('Room · Slab edge')
    expect(targetAt(doc(), { room: { levelId: 'ground' } }, 'slabEdge', { x: 0, z: 0 })).toBeNull()
  })

  it('paints one slab of a level, passed twice, as one part in one commit, and none beside it', () => {
    paintStroke([edge('l1', -2), edge('l1', -2)], stone)
    expect(labels()).toEqual(['Paint 1 part'])
    expect([own(), level('l1').slabEdge]).toEqual([[{ kind: 'stone', color: 'sage' }], undefined])
    useHouse.getState().undo()
    expect(own()).toEqual([])
    useHouse.getState().redo()
    expect(own()).toEqual([{ kind: 'stone', color: 'sage' }])
  })

  it('counts two slabs as two parts', () => {
    paintStroke([edge('l1', -2), edge('l1', 2), edge('l2', -2)], stone)
    expect(labels()).toEqual(['Paint 3 parts'])
  })

  it('sets an unset edge even with the finish it already shows, so it no longer follows the ceiling below', () => {
    paintStroke([edge('l1', -2)], { family: 'wall', kind: BRICK.kind, color: BRICK.color, colourOnly: false })
    expect(own()).toEqual([BRICK])
  })

  it("shares one new record with the same room's floor", () => {
    const floor = targetAt(doc(), { room: { levelId: 'l1' } }, 'floor', { x: -2, z: 0 })!
    paintStroke([floor, edge('l1', -2)], stone)
    expect(Object.values(doc().rooms).filter((room) => room.levelId === 'l1')).toMatchObject([{ floor: { color: 'sage' }, edge: { kind: 'stone', color: 'sage' } }])
  })

  it('keeps the kind shown at the hit piece when painting colour only, or a kind a wall cannot take', () => {
    paintStroke([edge('l1', 2)], { ...stone, colourOnly: true })
    expect(own()).toEqual([{ kind: 'wood', color: 'sage' }])
    paintStroke([edge('l1', 2)], { family: 'floor', kind: 'carpet', color: 'rose', colourOnly: false })
    expect(own()).toEqual([{ kind: 'wood', color: 'rose' }])
  })

  it('picks up what the hit piece wears, with no commit', () => {
    pickUp(edge('l1', 2))
    expect(useBrush.getState()).toMatchObject({ family: 'wall', ...WOOD })
    pickUp(edge('l1', -2))
    expect(useBrush.getState()).toMatchObject(BRICK)
    expect(labels()).toEqual([])
  })

  it("paints a drawn floor's own, which shows chalk while unset", () => {
    useHouse.getState().commit('floor', (draft) => {
      draft.floors.f = { id: 'f', levelId: 'l1', nodes: [{ x: 5, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 1 }], finish: { kind: 'oak', color: '#be9060' }, height: 0, sideFinish: CHALK }
    })
    const target = targetAt(doc(), { selection: { kind: 'floor', id: 'f' } }, 'slabEdge', { x: 5.5, z: 0 })!
    expect(target.finish.read(doc())).toEqual(CHALK)
    paintStroke([target], stone)
    expect([doc().floors.f.edge, own(), level('l1').slabEdge]).toEqual([{ kind: 'stone', color: 'sage' }, [], undefined])
  })
})

describe('the level card', () => {
  const part = () => levelSlabEdgePart('l1')

  it('sets it in one commit, even when the pick equals what it showed, and resets it in one', () => {
    const shown = part().read(doc())!
    expect(part().read(doc())).toBe(shown)
    expect(setPartColor(part(), shown.color as WallFinish['color'])).toBe(true)
    expect(setPartKind(part(), 'concrete')).toBe(true)
    expect(level('l1').slabEdge?.kind).toBe('concrete')
    expect(resetSlabEdge('l1')).toBe(true)
    expect(Object.hasOwn(level('l1'), 'slabEdge')).toBe(false)
    expect(resetSlabEdge('l1')).toBe(false)
    expect(labels()).toHaveLength(3)
    useHouse.getState().undo()
    expect(level('l1').slabEdge?.kind).toBe('concrete')
  })

  it('shows chalk on a level with no rooms, and nothing to edit on the ground', () => {
    useHouse.getState().load({ ...house(), walls: {} })
    expect(part().read(doc())).toEqual(CHALK)
    expect(levelSlabEdgePart('ground').read(doc())).toBeUndefined()
  })

  it('has a row for levels above the ground only', () => {
    // Static rendering reads a store's initial state, so the house is put there for the moment.
    const initial = useHouse.getInitialState()
    const kept = initial.doc
    initial.doc = doc()
    expect(renderToStaticMarkup(<SlabEdgeRow levelId="ground" />)).toBe('')
    expect(renderToStaticMarkup(<SlabEdgeRow levelId="l1" />)).toContain('Same as walls and ceiling')
    initial.doc = kept
  })
})

describe('the level list', () => {
  it('takes the finish away with a deleted level, and undo brings it back', () => {
    setPartKind(levelSlabEdgePart('l1'), 'stone')
    setPartColor(levelSlabEdgePart('l1'), 'sage')
    deleteLevel('l1')
    expect(doc().levels.some((one) => one.slabEdge)).toBe(false)
    useHouse.getState().undo()
    expect(level('l1').slabEdge).toEqual({ kind: 'stone', color: 'sage' })
  })

  it('is never overwritten by pasting a group', () => {
    setPartKind(levelSlabEdgePart('l1'), 'stone')
    const { clip } = extractGroup(doc(), [{ kind: 'wall', id: 'l1-0' }])
    const target = house()
    target.walls = {}
    target.levels[1].slabEdge = WOOD
    const result = insertClip(target, clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }, { freshIds: true })
    expect('doc' in result && result.doc.levels).toEqual(target.levels)
  })
})

describe('drawn', () => {
  let rig: Rig
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    useBrush.setState({ stroke: [] })
    useUI.setState({ tool: 'select' })
    vi.unstubAllGlobals()
  })

  async function open(house: HouseDoc, node = <FloorsLayer />) {
    useHouse.getState().load(house)
    useUI.setState({ tool: 'paint', activeLevelId: 'l2' })
    rig = await mountScene(node)
  }
  /** the edge materials of the slabs of one level, found by their pick tags */
  const edges = (levelId: string) =>
    rig.find(isMesh).filter((mesh) => {
      const tag = pickOf(mesh)
      return Array.isArray(mesh.material) && tag !== null && 'room' in tag && tag.room.levelId === levelId
    }).map((mesh) => (mesh.material as unknown[])[1])

  it('wears the ceilings below while unset', async () => {
    await open(house())
    expect(new Set(edges('l1'))).toEqual(new Set([slabEdgeFor(BRICK), slabEdgeFor(WOOD)]))
  })

  it('wears the set finish on every piece of that level only, drawn floors included', async () => {
    const raw = house()
    raw.levels[1].slabEdge = { kind: 'stone', color: 'ink' }
    raw.floors.f = { id: 'f', levelId: 'l1', nodes: [{ x: 5, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 1 }], finish: { kind: 'oak', color: '#be9060' }, height: 0, sideFinish: CHALK }
    await open(raw)
    const set = slabEdgeFor({ kind: 'stone', color: 'ink' })
    expect(edges('l1')).toEqual([set, set])
    expect(rig.find(isMesh).filter((mesh) => Array.isArray(mesh.material) && (mesh.material as unknown[])[1] === set)).toHaveLength(3)
    expect(edges('l2')).toEqual([slabEdgeFor(CHALK), slabEdgeFor(CHALK)])
  })

  it('fills the edge faces of the slab a stroke passed, and of no other', async () => {
    await open(house(), (
      <>
        <FloorsLayer />
        <PaintLayer />
      </>
    ))
    const before = rig.find(isMesh).length
    await act(async () => useBrush.setState({ stroke: [edge('l1', -2)] }))
    expect(rig.find(isMesh)).toHaveLength(before + 1)
  })
})
