// A still page draws less often and wakes at once (SPEC v51 rule 2).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../core/ui'
import { mountRig, type RigRoot } from './camera/rigHarness'
import { PageRest } from './PageRest'
import { grainNow, RESTING_MS, still, STILL_MS, stir, useRest } from './rest'

let rig: RigRoot
const resting = () => useRest.getState().resting

beforeEach(async () => {
  vi.useFakeTimers()
  // The tests have no page of their own; what the page listens to is enough.
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  rig = await mountRig(<PageRest />)
  await act(async () => rig.state().setFrameloop('always'))
})
afterEach(async () => {
  await rig.unmount()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const pass = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
const frame = () => act(async () => rig.state().advance(performance.now()))
async function toRest() {
  await frame()
  await pass(STILL_MS)
  await frame()
}

describe('a page where nothing moves', () => {
  it('rests after a while, and not before', async () => {
    await frame()
    await pass(STILL_MS - 50)
    await frame()
    expect([resting(), rig.state().frameloop]).toEqual([false, 'always'])
    await pass(50)
    await frame()
    expect([resting(), rig.state().frameloop]).toEqual([true, 'demand'])
  })

  it.each<[string, () => void]>([
    ['the pointer moves', () => window.dispatchEvent(new Event('pointermove'))],
    ['a key goes down', () => window.dispatchEvent(new Event('keydown'))],
    ['the wheel turns', () => window.dispatchEvent(new Event('wheel'))],
    ['the interface changes', () => useUI.setState({ selected: [] })],
    ['something says it moved', () => stir()],
  ])('draws at full rate again as soon as %s', async (_, move) => {
    await toRest()
    await act(async () => move())
    expect([resting(), rig.state().frameloop]).toEqual([false, 'always'])
  })

  it('does not rest while the camera is on its way', async () => {
    await frame()
    for (let i = 0; i < 30; i += 1) {
      await pass(100)
      rig.state().camera.position.x += 0.1
      rig.state().camera.updateMatrixWorld()
      await frame()
    }
    expect(resting()).toBe(false)
  })

  it('leaves a canvas set aside as it is', async () => {
    await toRest()
    await act(async () => rig.state().setFrameloop('never'))
    await act(async () => stir())
    expect(rig.state().frameloop).toBe('never')
  })

  it('goes back to full rate when a canvas set aside while it rested is given back as it was (the cell editor)', async () => {
    await toRest()
    const loop = rig.state().frameloop
    expect(loop).toBe('demand')
    await act(async () => rig.state().setFrameloop('never'))
    await act(async () => useUI.getState().setHoveredNode(null))
    await pass(5000)
    expect(rig.state().frameloop).toBe('never')
    await act(async () => rig.state().setFrameloop(loop))
    await pass(RESTING_MS)
    expect([resting(), rig.state().frameloop]).toEqual([false, 'always'])
    // and it can rest again
    await toRest()
    expect(resting()).toBe(true)
  })

  it('rests though the camera still glides by steps no eye can see, and not while they add up to a move', async () => {
    await frame()
    const glide = async (step: number) => {
      for (let i = 0; i < 25; i += 1) {
        await pass(100)
        rig.state().camera.position.x += step * 0.8 ** i
        rig.state().camera.updateMatrixWorld()
        await frame()
      }
    }
    await glide(1e-5)
    expect(resting()).toBe(true)
    await act(async () => stir())
    for (let i = 0; i < 40; i += 1) {
      await pass(100)
      rig.state().camera.position.x += 2e-5
      rig.state().camera.updateMatrixWorld()
      await frame()
    }
    expect(resting()).toBe(false)
  })

  it('is at full rate once it is gone', async () => {
    await toRest()
    await rig.unmount()
    expect(resting()).toBe(false)
  })
})

describe('the film grain', () => {
  it('is at full strength while things move, softens before the page rests, and holds still then', () => {
    stir(1000)
    expect(grainNow(0.01, 1000)).toEqual({ share: 1, delta: 0.01 })
    const late = grainNow(0.01, 1000 + STILL_MS - 100)
    expect(late.share).toBeLessThan(0.6)
    expect(late.delta).toBe(0.01)
    expect(still(1000 + STILL_MS)).toBe(true)
    useRest.setState({ resting: true })
    expect(grainNow(0.1, 9000)).toEqual({ share: 0.35, delta: 0 })
    useRest.setState({ resting: false })
  })
})
