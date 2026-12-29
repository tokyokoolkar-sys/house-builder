// v56 (SPEC v56 rules 8 to 10): the build grid lies on every floor of the storey in view, at that floor's height, and runs on across
// the lot where there is none; it is worked out anew only when a floor, the lot or its size changes.
import { act } from 'react'
import type { LineBasicMaterial, LineSegments, Object3D } from 'three'
import { Color } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../core/doc'
import { DEFAULT_FINISH } from '../core/finishes'
import { useLookStore } from '../core/look'
import { useHouse } from '../core/store'
import { DEFAULT_HOUR, HOUR_STEP, useSunSettings } from '../core/sunSettings'
import type { ColorRef, FloorFinishKind, HouseDoc, Vec2 } from '../core/types'
import { useUI } from '../core/ui'
import { setHidden } from '../core/visibility'
import { FloorsLayer } from '../features/floors/FloorsLayer'
import { at, wall } from '../features/walls/testDocs'
import { mountScene, type Rig } from '../features/walls/testRig'
import { Grid } from './Grid'
import { gridOnFloors, gridTone } from './gridFloors'
import { groundSubscribers } from './groundPointer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const box = (x: number, z: number, w: number, d: number): Vec2[] => [at(x, z), at(x + w, z), at(x + w, z + d), at(x, z + d)]
/** a height over the first storey's floor, to the millimetre */
const up = (y: number, storeys = 1) => Math.round((3 * storeys + y) * 1000) / 1000

/** A room of 4 x 4 m on each storey but the last, with a flat floor beside it, a platform, a sunken floor and a glass one. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels[0].height = 2.8
  doc.levels.push({ id: 'l1', height: 2.8 }, { id: 'l2', height: 2.8 })
  for (const levelId of ['ground', 'l1'])
    box(-10.5, -10.5, 4, 4).forEach((a, i, ring) => {
      const b = ring[(i + 1) % 4]
      doc.walls[`${levelId}-${i}`] = { ...wall(`${levelId}-${i}`, [a.x, a.z, b.x, b.z]), levelId }
    })
  const floor = (id: string, levelId: string, nodes: Vec2[], height: number, kind: FloorFinishKind = 'oak') =>
    void (doc.floors[id] = { id, levelId, nodes, height, finish: DEFAULT_FINISH.floor(kind), sideFinish: DEFAULT_FINISH.wall() })
  floor('flat', 'ground', box(-4.5, -10.5, 4, 4), 0)
  floor('platform', 'ground', box(1.5, -10.5, 4, 4), 0.4)
  floor('pit', 'ground', box(1.5, 1.5, 4, 4), -0.6)
  floor('pale', 'ground', box(-4.5, 1.5, 4, 4), 0, 'tile')
  floor('glass', 'ground', box(-10.5, 1.5, 4, 4), 0, 'glass')
  floor('up', 'l1', box(1.5, -10.5, 4, 4), 0.4)
  doc.voids.hole = { id: 'hole', levelId: 'l1', nodes: box(-9.5, -9.5, 2, 2), railing: false, railingFinish: DEFAULT_FINISH.steel() }
  return doc
}

const isGrid = (o: Object3D): o is LineSegments => 'isLineSegments' in o && 'color' in ((o as LineSegments).material as object)
let rig: Rig
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))
const show = (state: Partial<ReturnType<typeof useUI.getState>>) => act(async () => useUI.setState(state))
const lines = () => rig.find(isGrid)
const colour = (line: LineSegments) => (line.material as LineBasicMaterial).color
/** How strong the dark lines are, and the light ones. */
const strengths = () => [false, true].map((light) => [...new Set(lines().filter((line) => colour(line).r > 0.5 === light).map((line) => (line.material as LineBasicMaterial).opacity.toFixed(2)))].sort())

/** The lines over a spot, as drawn: their heights in the world, and in what. */
function over(x: number, z: number): { y: number; light: boolean }[] {
  return lines().flatMap((line) => {
    const p = line.geometry.getAttribute('position')
    const found: { y: number; light: boolean }[] = []
    for (let i = 0; i < p.count; i += 2) {
      const [x1, x2, z1, z2] = [p.getX(i), p.getX(i + 1), p.getZ(i), p.getZ(i + 1)]
      const near = Math.abs(x - Math.max(Math.min(x, Math.max(x1, x2)), Math.min(x1, x2))) + Math.abs(z - Math.max(Math.min(z, Math.max(z1, z2)), Math.min(z1, z2)))
      if (near < 1e-6) found.push({ y: Math.round((p.getY(i) + line.matrixWorld.elements[13]) * 1000) / 1000, light: colour(line).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5 })
    }
    return found
  })
}
const heights = (x: number, z: number) => over(x, z).map(({ y }) => y)

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', cutaway: 'up', gridSizes: { wall: 1, shape: 0.5 } })
  rig = await mountScene(<><FloorsLayer /><Grid /></>)
  await settle()
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the grid lies on every floor (rule 8)', () => {
  it('stands a little over each floor of the ground, and on the grass beside them', () => {
    expect(heights(-8, -8.5)).toEqual([0.015])
    expect(heights(-2, -8.5)).toEqual([0.015])
    expect(heights(3, -8.5)).toEqual([0.405])
    expect(heights(3, 3.5)).toEqual([-0.595])
    expect(heights(-8, 3.5)).toEqual([0.015])
    expect(heights(8, 8.5)).toEqual([0.005])
  })

  it('stands on the storey in view, over its openings, and across an empty one', async () => {
    await show({ activeLevelId: 'l1' })
    expect(heights(-7, -7.5)).toEqual([up(0.015)])
    expect(heights(-8, -8.5)).toEqual([up(0.015)])
    expect(heights(3, -8.5)).toEqual([up(0.405)])
    expect(heights(8, 8.5)).toEqual([up(0.005)])
    await show({ activeLevelId: 'l2' })
    expect(heights(-8, -8.5)).toEqual([up(0.005, 2)])
  })

  it('goes back down where a floor is hidden, and follows one that moves', async () => {
    await act(async () => setHidden([{ kind: 'floor', id: 'platform' }], true))
    expect(heights(3, -8.5)).toEqual([0.005])
    await act(async () => useHouse.getState().commit('Move', (draft) => void (draft.floors.pit.nodes = box(6.5, 1.5, 4, 4))))
    expect(heights(3, 3.5)).toEqual([0.005])
    expect(heights(8, 3.5)).toEqual([-0.595])
  })

  it('draws no stretch of a line twice, floors over one another among them', () => {
    const finish = DEFAULT_FINISH.floor()
    const low = { levelId: 'l', outline: box(-2, -2, 4, 4), top: 0.01, finish }
    const high = { levelId: 'l', outline: box(0, 0, 4, 4), top: 0.5, finish }
    const { light } = gridOnFloors([low, high], { hx: 5, hz: 5, step: 1 })
    let length = 0
    for (let i = 0; i < light.length; i += 6) length += Math.abs(light[i + 3] - light[i]) + Math.abs(light[i + 5] - light[i + 2])
    expect(length).toBeCloseTo(2 * 11 * 10, 6)
    const at = (y: number) => light.filter((v, i) => i % 6 === 1 && Math.abs(v - y) < 1e-9).length
    // Lines along its two near and two far edges count as on it.
    expect([at(0.505), at(0.015) > 0]).toEqual([10, true])
  })
})

describe('the lines read on every floor (rule 9)', () => {
  it('are dark on a light floor and light on the others, on glass and in a pool', () => {
    expect(over(-2, 3.5)).toEqual([{ y: 0.015, light: false }])
    expect(over(-2, -8.5)).toEqual([{ y: 0.015, light: true }])
    const tone = (kind: FloorFinishKind, color?: ColorRef) => gridTone({ ...DEFAULT_FINISH.floor(kind), ...(color && { color }) })
    expect((['oak', 'carpet', 'lawn', 'deck'] as const).map((kind) => tone(kind))).toEqual(Array(4).fill('light'))
    expect((['tile', 'gravel', 'concrete', 'stone'] as const).map((kind) => tone(kind))).toEqual(Array(4).fill('dark'))
    expect([tone('oak', '#ffffff'), tone('tile', '#202020'), tone('glass'), tone('water')]).toEqual(['dark', 'light', 'clear', 'clear'])
  })

  it('are dark on a light floor in a room of dark boards', async () => {
    expect(over(-8, -8.5)).toEqual([{ y: 0.015, light: true }])
    await act(async () => useHouse.getState().commit('Lay', (draft) => void (draft.floors.inside = { id: 'inside', levelId: 'ground', nodes: box(-9.5, -9.5, 2, 2), height: 0, finish: DEFAULT_FINISH.floor('tile'), sideFinish: DEFAULT_FINISH.wall() })))
    expect(over(-8, -8.5)).toEqual([{ y: 0.025, light: false }])
    expect(over(-7, -7.2)).toEqual([{ y: 0.015, light: true }])
  })

  it('takes the middle greys as they read by day: dark on concrete, light on a blue-grey carpet', () => {
    expect([gridTone({ kind: 'concrete', color: '#a9a9a5' }), gridTone({ kind: 'carpet', color: '#8f9aa8' })]).toEqual(['dark', 'light'])
  })

  it('stand out by a quarter at least on any grey, whichever they are', () => {
    const [light, dark] = ['light', 'dark'].map((tone) => {
      const line = lines().find((one) => colour(one).r > 0.5 === (tone === 'light'))!
      const { r, g, b } = colour(line)
      return { lum: 0.2126 * r + 0.7152 * g + 0.0722 * b, opacity: (line.material as LineBasicMaterial).opacity }
    })
    for (let grey = 0; grey < 256; grey += 5) {
      const color = `#${grey.toString(16).padStart(2, '0').repeat(3)}` as ColorRef
      const floor = new Color(color).r
      const drawn = gridTone({ kind: 'tile', color }) === 'dark' ? dark : light
      const line = floor + drawn.opacity * (drawn.lum - floor)
      expect((Math.max(floor, line) + 0.05) / (Math.min(floor, line) + 0.05), color).toBeGreaterThan(1.25)
    }
  })
})

describe('the lines on a light floor through the hours (rule 9)', () => {
  const at = (state: Partial<ReturnType<typeof useSunSettings.getState>>) => act(async () => useSunSettings.setState({ mood: null, weather: 'clear', ...state }))
  const onTile = () => over(-2, 3.5)[0].light
  afterEach(() => act(async () => {
    useSunSettings.setState({ hour: DEFAULT_HOUR, mood: null, weather: 'clear' })
    useLookStore.setState({ look: 'new' })
  }))

  it('are dark by day and light from a low sun on, and change once each way, on lines that stay the same', async () => {
    const before = lines().map((line) => line.geometry)
    const seen: boolean[] = []
    for (let hour = 0; hour <= 24; hour += HOUR_STEP) {
      await at({ hour })
      seen.push(onTile())
    }
    expect(seen.filter((light, i) => i > 0 && light !== seen[i - 1])).toEqual([false, true])
    expect([8, 12, 17, 17.25, 22].map((hour) => seen[hour / HOUR_STEP])).toEqual([false, false, false, true, true])
    lines().forEach((line, i) => expect(line.geometry).toBe(before[i]))
  })

  it('stay dark longer under cloud, and are light at night however little the sun sinks', async () => {
    await at({ hour: 17.5 })
    expect(onTile()).toBe(true)
    await at({ hour: 17.5, weather: 'overcast' })
    expect(onTile()).toBe(false)
    await at({ hour: 18.25, weather: 'overcast' })
    expect(onTile()).toBe(true)
    await at({ hour: 12, mood: 'night' })
    expect(onTile()).toBe(true)
  })

  it('are stronger where they are dark, the finer step in the same proportion, and all as light ones are at night', async () => {
    await show({ tool: 'floor', gridSizes: { ...useUI.getState().gridSizes, wall: 1, shape: 0.5 } })
    await at({ hour: 12 })
    expect(strengths()).toEqual([['0.29', '0.60'], ['0.20', '0.42']])
    await at({ hour: 22 })
    expect(strengths()).toEqual([[], ['0.20', '0.42']])
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(strengths()).toEqual([['0.29', '0.60'], ['0.20', '0.42']])
  })

  it('are dark at every hour in Classic, whose light is the same at all of them', async () => {
    await act(async () => useLookStore.setState({ look: 'classic' }))
    await at({ hour: 22 })
    expect(onTile()).toBe(false)
  })

  it('leave the other floors as they are: light on dark boards, glass and grass at every hour', async () => {
    for (const hour of [12, 22]) {
      await at({ hour })
      expect([over(-2, -8.5), over(-8, 3.5), over(8, 8.5)].map(([line]) => line.light)).toEqual([true, true, true])
    }
  })
})

describe('the grid is worked out anew only when it must be (rule 10)', () => {
  it('keeps its lines through changes to anything but a floor, the lot and its size', async () => {
    const before = lines().map((line) => line.geometry)
    const commit = (label: string, change: (draft: HouseDoc) => void) => act(async () => useHouse.getState().commit(label, change))
    await commit('Paint', (draft) => void (draft.walls['ground-0'].finish.left = { kind: 'brick', color: '#aa2200' }))
    await commit('Upstairs', (draft) => void (draft.floors.up.height = 0.8))
    await act(async () => useHouse.getState().load(structuredClone(useHouse.getState().doc)))
    expect(lines().map((line) => line.geometry)).toEqual(before)
    lines().forEach((line, i) => expect(line.geometry).toBe(before[i]))
    await commit('Raise', (draft) => void (draft.floors.platform.height = 0.8))
    expect(heights(3, -8.5)).toEqual([0.805])
    await show({ gridSizes: { wall: 0.5, shape: 0.5 } })
    expect(heights(-7.5, -8.25)).toEqual([0.015])
    await commit('Lot', (draft) => void (draft.lot = { w: 40, d: 40 }))
    expect(heights(18, 18.25)).toEqual([0.005])
  })
})
