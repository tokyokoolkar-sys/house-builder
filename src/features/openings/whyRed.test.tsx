// v57: an opening that cannot stand where it waits says why, at its ghost and at a click or a release there, as a wall and a saved part do.
import type { ReactNode } from 'react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { moveProblem, releasePlace } from './drag'
import { useOpeningGhost } from './ghostStore'
import { OpeningGhost } from './OpeningGhost'
import { hoverOpeningAt, placeOpeningAt } from './placeOpening'

const said = vi.hoisted(() => ({ now: [] as unknown[] }))
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => (said.now.push(children), null), Line: () => null, Edges: () => null }))

const TAKEN = 'Overlaps another opening'
let rig: Rig
const doc = () => useHouse.getState().doc
const openings = () => Object.values(doc().openings)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
/** What the labels say after this. */
const after = async (run: () => void) => {
  said.now = []
  await act(async () => run())
  return said.now.at(-1) ?? null
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useOpeningGhost.setState({ ghost: null, placed: null })
  useHouse.getState().load(docWith({ w: [-6, 0, 6, 0] }))
  useUI.setState({ tool: 'opening', activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
  useUI.getState().setOpeningPreset('windowSmall')
  placeOpeningAt('w', 6)
  useOpeningGhost.setState({ ghost: null, placed: null })
  rig = await mountScene(<OpeningGhost />)
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
})

describe('a new opening', () => {
  it('says at its ghost why it is red, and nothing where it can stand', async () => {
    expect(await after(() => hoverOpeningAt('w', 6))).toBe(TAKEN)
    expect(await after(() => hoverOpeningAt('w', 2))).toBeNull()
  })

  it('says it at a click there too, and places nothing', () => {
    placeOpeningAt('w', 6)
    expect([openings().length, toasts()]).toEqual([1, [TAKEN]])
  })

  it('says nothing at a second click on the one just placed', () => {
    placeOpeningAt('w', 2)
    placeOpeningAt('w', 2)
    expect([openings().length, toasts()]).toEqual([2, []])
  })
})

it('one that is dragged says why it is red, and why it goes back', async () => {
  placeOpeningAt('w', 2)
  const moving = openings().find(({ offset }) => offset < 4) as Opening
  const ghost = (offset: number) => ({ wallId: 'w', offset, movingId: moving.id })
  expect(await after(() => useOpeningGhost.getState().show(ghost(6)))).toBe(TAKEN)
  expect([moveProblem(doc(), ghost(6), moving.id), releasePlace(doc(), ghost(6), moving.id)]).toEqual([TAKEN, null])
  // Where it is, and where it fits, there is nothing to say.
  expect([ghost(moving.offset), ghost(9)].map((one) => moveProblem(doc(), one, moving.id))).toEqual([null, null])
})
