// The render timer (SPEC v21 rule 2): every call is timed, still runs, and is put back as it was.
import { describe, expect, it, vi } from 'vitest'
import { timeRenderCalls } from './timing'

describe('timeRenderCalls', () => {
  it('reports each call, which still runs with its arguments', () => {
    const scene = { name: 'scene' }
    const camera = { name: 'camera' }
    const target = { render: vi.fn() }
    const original = target.render
    const onCall = vi.fn()
    timeRenderCalls(target, onCall)
    target.render(scene, camera)
    target.render(scene, camera)
    expect(original).toHaveBeenCalledTimes(2)
    expect(original).toHaveBeenLastCalledWith(scene, camera)
    expect(onCall).toHaveBeenCalledTimes(2)
    for (const [ms] of onCall.mock.calls) expect(ms).toBeGreaterThanOrEqual(0)
  })

  it('puts the original back when it is restored', () => {
    const target = { render: vi.fn() }
    const original = target.render
    const restore = timeRenderCalls(target, () => {})
    expect(target.render).not.toBe(original)
    restore()
    expect(target.render).toBe(original)
  })
})
