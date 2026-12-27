// The stair's arrows: which there are and where, what a pull shows, says and commits, and where it stops (SPEC v55 rules 25 to 32).
import { act } from 'react'
import { Vector3, type BoxGeometry, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { SelectLayer } from '../../hud/SelectLayer'
import { arrowCentre, dragArrow, pixelsApart, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { useStairDrag } from './stairDrag'
import { StairArrows } from './StairArrows'
import { STAIR_THROUGH_WALL } from './stairRules'
import { StairsLayer } from './StairsLayer'

const said = vi.hoisted(() => ({ last: null as unknown }))
vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: unknown }) => {
    said.last = children
    return null
  },
}))

let rig: Rig
const stair = (): Stair => useHouse.getState().doc.stairs.s
const commits = () => useHouse.getState().past.length

const Selected = () => <StairArrows stair={useHouse((s) => s.doc.stairs.s)} />

/** A 1 m stair climbing +x from the origin, changed by `patch`; with a wall along z = `wallAt` when asked. */
async function open(patch: Partial<Stair> = {}, wallAt?: number, edit: (doc: HouseDoc) => void = () => {}) {
  const doc = wallAt === undefined ? emptyDoc() : docWith({ w: [-5, wallAt, 9, wallAt] })
  doc.stairs.s = { id: 's', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' }, ...patch }
  edit(doc)
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, toasts: [] })
  rig = await mountScene(<Selected />)
}
const names = () => rig.find((o): o is typeof o => o.name.startsWith('arrow:')).map((o) => o.name.slice(6)).sort()

/** Presses an arrow and moves by `by`, without letting go: further first, for a click's slop is over a metre on this small screen. */
async function hold(name: string, by: World) {
  const from = arrowCentre(rig, name)!
  await rig.send('Down', from, 1)
  for (const far of [10, 1]) await rig.send('Move', [from[0] + by[0] * far, from[1] + by[1] * far, from[2] + by[2] * far], 1)
}
const release = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ activeLevelId: GROUND_LEVEL_ID })
  said.last = null
})
afterEach(async () => {
  await rig?.unmount()
  useStairDrag.setState({ drag: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('which arrows there are', () => {
  it('has one arrow out of each long side, in the middle of its length', async () => {
    await open()
    const right = arrowCentre(rig, 'right')!
    const left = arrowCentre(rig, 'left')!
    // The stair climbs +x, so its right is +z; the arrow is half its length (0.5 m) out from the side.
    expect(right[2]).toBeCloseTo(0.5 + 0.5)
    expect(left[2]).toBeCloseTo(-0.5 - 0.5)
    expect(right[0]).toBeCloseTo(left[0])
    expect(right[0]).toBeGreaterThan(1)
  })

  it('a straight stair, one with landings, one with a flight too short to bend, and a spiral', async () => {
    await open()
    expect(names()).toEqual(['bend:0', 'climb', 'left', 'right'])
    await rig.unmount()
    await open({ bends: [{ steps: 3, turn: 'left' }, { steps: 7, turn: 'right' }] })
    expect(names()).toEqual(['bend:1', 'bend:2', 'climb', 'head-left', 'head-right', 'landing:0', 'landing:1', 'left', 'right', 'swing'])
    await rig.unmount()
    await open({ kind: 'spiral' })
    expect(names()).toEqual(['climb', 'outer'])
  })

  it('shows them from the storey above too, and not from the one below (rule 25)', async () => {
    const twoLevels = (doc: HouseDoc) => void doc.levels.push({ id: 'up', height: 3 })
    useUI.setState({ activeLevelId: 'up' })
    await open({}, undefined, twoLevels)
    expect(names()).toContain('bend:0')
    await rig.unmount()
    useUI.setState({ activeLevelId: GROUND_LEVEL_ID })
    await open({ levelId: 'up' }, undefined, twoLevels)
    expect(names()).toEqual([])
  })
})

describe('the width', () => {
  it('pulling the right side out widens it there only', async () => {
    await open()
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 0.1]])
    // Pulled 0.1 m: the width is 1.1, the foot's middle moved by half, so the left side is still at z -0.5.
    expect(stair().width).toBeCloseTo(1.1)
    expect(stair().at.z).toBeCloseTo(0.05)
    expect(stair().at.z - stair().width / 2).toBeCloseTo(-0.5)
    expect(commits()).toBe(1)
  })

  it('pulling the left side out mirrors it', async () => {
    await open()
    await dragArrow(rig, 'left', [[0, 0, -1.5], [0, 0, -0.1]])
    expect(stair().width).toBeCloseTo(1.1)
    expect(stair().at.z).toBeCloseTo(-0.05)
    expect(stair().at.z + stair().width / 2).toBeCloseTo(0.5)
  })

  it('stops at the widest allowed stair', async () => {
    await open()
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 5]])
    // v12: the widest is 2.0 m (1.2 m before).
    expect(stair().width).toBe(2)
  })

  it('stops just short of a wall, and the label says it is the wall', async () => {
    await open({}, 0.65)
    await hold('right', [0, 0, 0.6])
    expect(said.last).toBe(STAIR_THROUGH_WALL)
    await release()
    // 1.05 m still clears the wall; the next step would not.
    expect(stair().width).toBe(1.05)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('goes in steps of 0.05 m, and of 0.01 m with Shift held (rule 31)', async () => {
    await open()
    await hold('right', [0, 0, 0.13])
    expect(said.last).toBe('1.15 m wide')
    const at = arrowCentre(rig, 'right')!
    await rig.send('Move', [at[0], at[1], at[2] - 0.15 + 0.13], 1, false, true)
    expect(said.last).toBe('1.13 m wide')
    await release()
    expect(stair().width).toBe(1.13)
  })

  it('at the last flight the arrow stays under the pointer: the stair gains twice the pull, half on either side', async () => {
    await open({ bends: [{ steps: 9, turn: 'left' }] })
    await hold('head-right', [0.2, 0, 0])
    expect(useStairDrag.getState().drag?.stair.width).toBeCloseTo(1.4)
    expect(said.last).toBe('1.40 m wide')
  })
})

describe('the bend', () => {
  it('shows and says what it is while held, and commits it as one step', async () => {
    await open()
    await hold('bend:0', [0, 0, 0.6])
    expect(said.last).toBe('Quarter turn · 9 + 9 steps')
    expect(stair().bends).toBeUndefined()
    const from = arrowCentre(rig, 'bend:0')!
    await rig.send('Move', [from[0], from[1], from[2] + 1], 1)
    expect(said.last).toBe('Half turn · 9 + 9 steps')
    await release()
    expect(stair().bends).toEqual([{ steps: 9, turn: 'right', half: true }])
    expect(commits()).toBe(1)
    expect(useStairDrag.getState().drag).toBeNull()
  })

  it('back where it was pressed it commits nothing; Escape puts it back, and the release after it is nothing', async () => {
    await open()
    await dragArrow(rig, 'bend:0', [[0, 0, 1], [0, 0, 0.1]])
    expect(commits()).toBe(0)
    await hold('bend:0', [0, 0, 1])
    await act(async () => void emitToolKey('Escape'))
    expect(useStairDrag.getState().drag).toBeNull()
    await release()
    expect(commits()).toBe(0)
  })

  it('Escape gives up the pull and nothing else: the stair stays selected; the next Escape drops it', async () => {
    await open()
    const select = await mountScene(<SelectLayer />)
    await hold('right', [0, 0, 0.5])
    await act(async () => void emitToolKey('Escape'))
    expect(useStairDrag.getState().drag).toBeNull()
    expect(useUI.getState().selection).toEqual({ kind: 'stair', id: 's' })
    await release()
    await act(async () => void emitToolKey('Escape'))
    expect(useUI.getState().selection).toBeNull()
    await select.unmount()
  })

  it('Escape ends an arrow’s own pull, also where the stair was selected as its tool was left: moving on shows nothing more', async () => {
    await open()
    await rig.unmount()
    rig = await mountScene(<StairsLayer />)
    await hold('right', [0, 0, 0.5])
    expect(useStairDrag.getState().drag).not.toBeNull()
    await act(async () => void emitToolKey('Escape'))
    const from = arrowCentre(rig, 'right')!
    await rig.send('Move', [from[0], from[1], from[2] + 9], 1)
    expect(useStairDrag.getState().drag).toBeNull()
    await release()
    expect(commits()).toBe(0)
  })

  it('a second pull right after the first starts from the stair the first one left', async () => {
    await open()
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 0.1]])
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 0.1]])
    expect(stair().width).toBeCloseTo(1.2)
    expect(commits()).toBe(2)
  })

  it('an undo while it is held gives it up', async () => {
    await open()
    useHouse.getState().commit('Edit stair', (draft) => void (draft.stairs.s.width = 1.2))
    await hold('bend:0', [0, 0, 1])
    await act(async () => useHouse.getState().undo())
    await release()
    expect(stair()).toMatchObject({ width: 1 })
    expect(stair().bends).toBeUndefined()
    expect(commits()).toBe(0)
  })
})

describe('the landing, the swing and the climb', () => {
  it('a landing goes up the slope with the pointer, a step for a step', async () => {
    await open({ bends: [{ steps: 9, turn: 'left' }] })
    sideView(rig, [2.7, 1.6, 0])
    rig.camera().position.set(14, 1.6, 0)
    rig.camera().lookAt(2.7, 1.6, 0)
    rig.camera().updateMatrixWorld()
    // The upper flight climbs -z: two steps on are 0.56 m along it and 0.36 m up.
    await hold('landing:0', [0, 0.36, -0.56])
    expect(said.last).toBe('Quarter turn · 11 + 7 steps')
    await release()
    expect(stair().bends).toEqual([{ steps: 11, turn: 'left' }])
  })

  it('the first flight swings to where the pointer is', async () => {
    await open({ bends: [{ steps: 9, turn: 'left' }] })
    // Its landing is 2.24 to 3.24 m along +x and the upper flight climbs -z from there; the other side of it is at x 5.48.
    await dragArrow(rig, 'swing', [[5.4, 0, 0]])
    expect(stair().bends).toEqual([{ steps: 9, turn: 'right' }])
    expect(stair().at.x).toBeCloseTo(5.48)
    expect(commits()).toBe(1)
  })

  it('the climb goes up and down in steps of 0.05 m', async () => {
    await open()
    sideView(rig, [2.4, 1.6, 0])
    await hold('climb', [0, -0.6, 0])
    expect(said.last).toBe('2.60 m high')
    await release()
    expect(stair().climb).toBe(2.6)
  })

  it('a spiral widens at its outer edge', async () => {
    await open({ kind: 'spiral' })
    await dragArrow(rig, 'outer', [[2, 0, 0], [0.2, 0, 0]])
    expect(stair()).toMatchObject({ width: 1.2, at: { x: 0, z: 0 } })
  })
})

describe('arrows that stand close together (rule 32)', () => {
  it('each is caught by an area at least 44 px across', async () => {
    await open({ bends: [{ steps: 9, turn: 'left' }] })
    await rig.frame()
    for (const name of names()) {
      const [hit] = rig.find((o): o is Mesh => o.name === `arrow:${name}`)
      const { width, height, depth } = (hit.geometry as BoxGeometry).parameters
      const [least] = [width, height, depth].sort((p, q) => p - q)
      // Its shortest side in metres, laid across the view of the camera, which looks straight down.
      const side = least * hit.getWorldScale(new Vector3()).x
      const [x, y, z] = arrowCentre(rig, name)!
      expect(pixelsApart(rig, [x - side / 2, y, z], [x + side / 2, y, z]), name).toBeGreaterThanOrEqual(43.9)
    }
  })

  it('from far off only the first in rank is left; the others are neither drawn nor caught', async () => {
    await open({ bends: [{ steps: 9, turn: 'left' }] })
    // At 20 m the whole stair is a few arrows wide on this 100 px screen.
    await rig.frame()
    const shown = () => rig.find((o): o is typeof o => o.name.startsWith('arrow:')).filter((o) => {
      for (let p: typeof o | null = o; p; p = p.parent) if (!p.visible) return false
      return true
    }).map((o) => o.name.slice(6))
    expect(shown()).toContain('swing')
    expect(shown()).not.toContain('climb')
    const climb = arrowCentre(rig, 'climb')!
    await rig.send('Down', climb, 1)
    await rig.send('Move', [climb[0], climb[1], climb[2] + 3], 1)
    expect(said.last).not.toMatch(/high/)
    await act(async () => void emitToolKey('Escape'))
    // Close by, they all have room.
    rig.camera().position.set(1, 3.2, 0.5)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(shown().length).toBeGreaterThan(4)
  })
})
