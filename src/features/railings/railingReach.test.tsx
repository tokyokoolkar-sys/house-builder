// SPEC v57 rule 11: what a click of the railing in the hand takes: one edge, every free one of its floor or roof, or none of them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { choose, useBar } from '../bar/barState'
import { takePart } from '../bar/barStore'
import { Strip } from '../bar/Strip'
import { markup, names } from '../bar/testBar'
import { newRoof } from '../roofs/room'
import { advance, mount, send, unmount, type World } from '../sizes/pointerHarness'
import { at, docWith } from '../walls/testDocs'
import { clearPoints, useRailingDraft } from './railingDraft'
import { edgeCandidates } from './railingEdges'
import { NO_FREE_EDGE, railingsAllRound } from './railingEdit'
import { FIRST_RAILING, useRailingSettings } from './railingSettings'
import { RailingTool } from './RailingTool'

const lines: [number, number, number][][] = []
vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))
vi.mock('../../scene/lines/Line', () => ({ Line: ({ points }: { points: [number, number, number][] }) => (lines.push(points), null) }))

/** A terrace 0.2 m high, x -4..4, z 0..6: far less of a drop than the button in More asks for. */
function terrace(walls: Parameters<typeof docWith>[0] = {}): HouseDoc {
  const doc = docWith(walls)
  doc.floors.p = { id: 'p', levelId: 'ground', height: 0.2, nodes: [at(-4, 0), at(4, 0), at(4, 6), at(-4, 6)], finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall() }
  return doc
}
const doc = () => useHouse.getState().doc
const railings = () => Object.values(doc().railings)
const labels = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const plan = (nodes: readonly Vec2[]) => nodes.map(({ x, z }) => [x, z].map((n) => Math.round(n * 1000) / 1000 + 0))
const EDGE: World = [1, 0.2, 0.05]

async function start(house: HouseDoc, reach?: string) {
  useHouse.getState().load(house)
  takePart('railing')
  if (reach) choose(reach)
  await mount(<><GroundCatcher /><RailingTool /></>)
}
async function over(spot: World, ctrlKey = false) {
  await send('Move', spot, { ctrlKey })
  await advance()
}
async function click(spot: World, ctrlKey = false) {
  await send('Down', spot, { buttons: 1, ctrlKey })
  await send('Up', spot, { ctrlKey })
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
  await send('Click', spot, { ctrlKey, detail: 1 })
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  lines.length = 0
  useRailingSettings.setState(FIRST_RAILING)
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [], objectSnap: false, pointerWorld: new THREE.Vector3() })
})
afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  clearPoints()
  vi.unstubAllGlobals()
})

it('its strip has the three, One edge first each time it is taken, and a sentence for each', async () => {
  await start(terrace(), 'corners')
  takePart('column')
  takePart('railing')
  expect(useBar.getState().choice).toBe('edge')
  expect(names(markup(<Strip />))).toEqual(expect.arrayContaining(['One edge', 'All round', 'By corners']))
  const said = ['edge', 'round', 'corners'].map((reach) => (choose(reach), /Click [^<]*/.exec(markup(<Strip />))![0]))
  expect(new Set(said).size).toBe(3)
})

describe('all round', () => {
  it('lights what it will lay, and lays one railing round the corners in one step, however little the floor drops', async () => {
    await start(terrace(), 'round')
    await over(EDGE)
    const ring = [[-4, 0], [4, 0], [4, 6], [-4, 6], [-4, 0]]
    expect(lines.at(-1)!.map(([x, , z]) => [x, z])).toEqual(ring)
    await click(EDGE)
    expect(railings().map(({ nodes, base, style }) => [plan(nodes), base, style])).toEqual([[ring, 0.2, 'classic']])
    expect([labels(), useRailingDraft.getState().points]).toEqual([['Railing all round'], []])
  })

  it('leaves out what has a wall or a railing', async () => {
    await start(terrace({ w: [-4, 6, 4, 6] }))
    await click(EDGE)
    choose('round')
    await advance()
    await click([4, 0.2, 3])
    expect(plan(railings()[1].nodes)).toEqual([[4, 0], [4, 6]])
    expect(railings().map(({ nodes }) => plan(nodes)).flat()).toHaveLength(6)
  })

  it('takes every edge that One edge takes one by one, on a flat roof with its overhang too', () => {
    const house = terrace()
    house.roofs.r = newRoof('r', { nodes: [at(-5, -8), at(5, -8), at(5, -4), at(-5, -4)], bulges: [0, 0.3, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 })
    useHouse.getState().load(house)
    const length = (nodes: readonly Vec2[]) => nodes.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - nodes[i].x, p.z - nodes[i].z), 0)
    for (const part of [{ kind: 'floor', id: 'p' }, { kind: 'roof', id: 'r' }] as const) {
      const one = edgeCandidates(doc(), 'ground').filter(({ along }) => along.id === part.id)
      const all = railingsAllRound(doc(), part, FIRST_RAILING)
      if (typeof all === 'string') throw new Error(all)
      expect(all.reduce((sum, { nodes }) => sum + length(nodes), 0)).toBeCloseTo(one.reduce((sum, { nodes }) => sum + length(nodes), 0), 2)
      expect(all.map(({ base = 0 }) => base)).toEqual(all.map(() => expect.closeTo(one[0].base, 5)))
    }
  })

  it('is refused with its reason where nothing is free', async () => {
    await start(terrace(), 'round')
    await click(EDGE)
    await click(EDGE)
    expect([railings().length, toasts(), labels()]).toEqual([1, [NO_FREE_EDGE], ['Railing all round']])
  })

  it('lays a Screen too, for that is the picture in the hand', async () => {
    useRailingSettings.setState({ look: 'plain-screen', height: 2 })
    await start(terrace(), 'round')
    await click(EDGE)
    expect(railings().map(({ kind, height }) => [kind, height])).toEqual([['screen', 2]])
  })
})

it('By corners no edge lights up, and a click on one sets the first point', async () => {
  await start(terrace(), 'corners')
  await over(EDGE)
  expect(lines).toEqual([])
  await click(EDGE)
  expect([railings(), useRailingDraft.getState().points.length]).toEqual([[], 1])
})

it("a fence of Garden's, on the same tool, takes one edge whatever was chosen for a railing", async () => {
  await start(terrace(), 'round')
  useBar.setState({ part: 'garden', choice: null })
  await advance()
  await click(EDGE)
  expect(railings().map(({ along }) => along?.edge)).toEqual([0])
})
