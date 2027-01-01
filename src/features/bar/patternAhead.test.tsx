// v57 (SPEC v57 rule 56): the pattern of the room's floor is drawn while Room is in the hand, and not in the moment the first room is placed.
import { act } from 'react'
import type { Texture } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useLookStore } from '../../core/look'
import { setAheadCompiler } from '../../scene/gi/shapesAhead'
import { stubCanvas } from '../finishes/canvasStub'
import { patternFor } from '../finishes/patterns'
import { finishTexture } from '../finishes/textures'
import { floorMaterial } from '../floors/materials'
import { DEFAULT_ROOM } from '../rooms/roomFinish'
import { mountScene, type Rig } from '../walls/testRig'
import { useBar } from './barStore'
import { HandsAhead } from './HandsAhead'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
/** what of the oak floor's pattern was asked for, in which picture, and whether the light waited meanwhile */
const { asked, clock, noted } = vi.hoisted(() => {
  const clock = { picture: 0, lightWaits: 0 }
  const asked: { piece: string; picture: number; lightWaits: number; made: unknown }[] = []
  const noted = <A extends unknown[]>(piece: string, draw: (...of: A) => Texture | null) => (...of: A) => {
    const made = draw(...of)
    if (of[0] === 'floor' && of[1] === 'oak') asked.push({ piece, ...clock, made })
    return made
  }
  return { asked, clock, noted }
})
vi.mock('../finishes/textures', async (real) => { const module = await real<typeof import('../finishes/textures')>(); return { ...module, finishTexture: noted('colours', module.finishTexture) } })
vi.mock('../finishes/normalMaps', async (real) => { const module = await real<typeof import('../finishes/normalMaps')>(); return { ...module, finishNormalMap: noted('relief', module.finishNormalMap) } })

let rig: Rig | null = null
/** the shaders that are being made */
let making: (() => void)[] = []
let frames: FrameRequestCallback[] = []
/** the moment right after a picture, as the page has it */
const pictures = async (count: number) => {
  for (let i = 0; i < count; i++) {
    clock.picture++
    await act(async () => {
      frames.splice(0).forEach((call) => call(10_000 + 5 * clock.picture))
      await new Promise((resolve) => setTimeout(resolve))
    })
  }
}
const pieces = () => asked.map(({ piece }) => piece)

/** It stays drawn from one test to the next, as in the page. */
const draw = vi.spyOn(patternFor('floor', 'oak')!, 'draw')

beforeEach(async () => {
  stubCanvas()
  asked.length = 0
  making = []
  frames = []
  Object.assign(clock, { picture: 0, lightWaits: 0 })
  vi.stubGlobal('requestAnimationFrame', (call: FrameRequestCallback) => frames.push(call))
  setAheadCompiler({
    compileShapes: () => new Promise((resolve) => void making.push(() => resolve(true))),
    holdForHand: () => (clock.lightWaits++, () => void clock.lightWaits--),
  })
  useLookStore.setState({ look: 'new' })
  useBar.setState({ part: 'room' })
  rig = await mountScene(<HandsAhead />)
  for (let i = 0; i < 30; i++) await rig.frame()
  await pictures(5)
})
afterEach(async () => {
  await rig?.unmount()
  setAheadCompiler(null)
  useBar.setState({ part: null })
  vi.unstubAllGlobals()
})
/** Lets the shaders be made, of the part and then of the marks. */
const shadersMade = async () => {
  for (let i = 0; i < 20; i++) {
    making.splice(0).forEach((done) => done())
    await pictures(1)
  }
}

it('its colours and its relief come after the shaders, each after a picture of its own, and the room takes those', async () => {
  expect(making.length).toBeGreaterThan(0)
  expect(clock.lightWaits).toBe(1)
  expect(asked).toEqual([])
  await shadersMade()
  await pictures(10)
  expect(pieces()).toEqual(['colours', 'relief'])
  const [colours, relief] = asked
  expect(relief.picture).toBeGreaterThan(colours.picture)
  // The light waits for the shaders, and not for these.
  expect([colours.lightWaits, relief.lightWaits]).toEqual([0, 0])
  expect(colours.made).not.toBe(finishTexture('floor', 'tile'))
  // What is placed wears the very ones that were drawn, so the values are the same and nothing is drawn for it.
  const placed = floorMaterial(DEFAULT_ROOM.floor) as unknown as { map: Texture; normalMap: Texture }
  expect(placed.map).toBe(colours.made)
  expect(placed.normalMap).toBe(relief.made)
  expect(draw).toHaveBeenCalledTimes(1)
})

it('put away after the one piece, it leaves the other; taken again, it goes on', async () => {
  for (let i = 0; i < 60 && asked.length === 0; i++) {
    making.splice(0).forEach((done) => done())
    await pictures(1)
  }
  expect(pieces()).toEqual(['colours'])
  await act(async () => useBar.setState({ part: null }))
  await pictures(20)
  expect(pieces()).toEqual(['colours'])
  await act(async () => useBar.setState({ part: 'room' }))
  await pictures(20)
  expect(pieces()).toContain('relief')
})

it('Classic has no relief, and none is drawn', async () => {
  useLookStore.setState({ look: 'classic' })
  await shadersMade()
  await pictures(10)
  expect(pieces()).toEqual(['colours'])
})
