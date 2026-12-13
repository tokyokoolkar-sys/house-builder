// The renderer choice (ROADMAP B4): WebGPU wherever the browser has an adapter, WebGL with ?renderer=webgl, decided once.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { probeWebGPU, readRendererChoice } from './renderer'

describe('readRendererChoice', () => {
  it('is WebGPU without the parameter where the browser has an adapter', () => {
    expect(readRendererChoice('', true)).toBe('webgpu')
    expect(readRendererChoice('?look=new&fps', true)).toBe('webgpu')
  })

  it('is WebGL without an adapter', () => {
    expect(readRendererChoice('', false)).toBe('webgl')
    expect(readRendererChoice('?look=new&fps', false)).toBe('webgl')
  })

  it('is WebGL with renderer=webgl, even where there is an adapter', () => {
    expect(readRendererChoice('?renderer=webgl', true)).toBe('webgl')
    expect(readRendererChoice('?look=new&renderer=webgl&fps', true)).toBe('webgl')
  })

  it('ignores any other renderer value: the adapter decides', () => {
    for (const value of ['webgpu', 'WebGPU', 'gpu', '']) {
      expect(readRendererChoice(`?renderer=${value}`, true)).toBe('webgpu')
      expect(readRendererChoice(`?renderer=${value}`, false)).toBe('webgl')
    }
  })
})

describe('probeWebGPU', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is false without navigator.gpu or without requestAdapter', async () => {
    expect(await probeWebGPU(undefined)).toBe(false)
    expect(await probeWebGPU({})).toBe(false)
  })

  it('asks for the adapter with the options three asks for', async () => {
    const requestAdapter = vi.fn(async () => ({}))
    expect(await probeWebGPU({ requestAdapter })).toBe(true)
    expect(requestAdapter).toHaveBeenCalledWith({ featureLevel: 'compatibility' })
  })

  it('is false when the adapter is null', async () => {
    expect(await probeWebGPU({ requestAdapter: async () => null })).toBe(false)
  })

  it('is false when the request throws', async () => {
    const requestAdapter = () => {
      throw new Error('no GPU process')
    }
    expect(await probeWebGPU({ requestAdapter })).toBe(false)
  })

  it('is false when the request rejects', async () => {
    expect(await probeWebGPU({ requestAdapter: async () => Promise.reject(new Error('no adapter')) })).toBe(false)
  })

  it('is false when the request has not answered by the timeout', async () => {
    vi.useFakeTimers()
    const pending = probeWebGPU({ requestAdapter: () => new Promise(() => {}) }, 100)
    await vi.advanceTimersByTimeAsync(100)
    expect(await pending).toBe(false)
  })

  it('is true when the adapter comes before the timeout', async () => {
    vi.useFakeTimers()
    const pending = probeWebGPU({ requestAdapter: async () => ({}) }, 100)
    expect(await pending).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('settleRendererChoice and rendererChoice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const fresh = () => import('./renderer')

  it('is WebGL until the choice is settled', async () => {
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } })
    const { rendererChoice } = await fresh()
    expect(rendererChoice()).toBe('webgl')
  })

  it('settles WebGPU where the browser gives an adapter', async () => {
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } })
    const { settleRendererChoice, rendererChoice } = await fresh()
    expect(await settleRendererChoice()).toBe('webgpu')
    expect(rendererChoice()).toBe('webgpu')
  })

  it('settles WebGL without an adapter', async () => {
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => null } })
    const { settleRendererChoice } = await fresh()
    expect(await settleRendererChoice()).toBe('webgl')
  })

  it('settles WebGL with renderer=webgl without asking for an adapter', async () => {
    const requestAdapter = vi.fn(async () => ({}))
    vi.stubGlobal('location', { search: '?renderer=webgl' })
    vi.stubGlobal('navigator', { gpu: { requestAdapter } })
    const { settleRendererChoice, rendererChoice } = await fresh()
    expect(await settleRendererChoice()).toBe('webgl')
    expect(rendererChoice()).toBe('webgl')
    expect(requestAdapter).not.toHaveBeenCalled()
  })

  it('settles once: the adapter is asked for once and the answer is kept', async () => {
    const requestAdapter = vi.fn(async () => ({}))
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('navigator', { gpu: { requestAdapter } })
    const { settleRendererChoice } = await fresh()
    const first = settleRendererChoice()
    expect(await settleRendererChoice()).toBe(await first)
    expect(await settleRendererChoice()).toBe('webgpu')
    expect(requestAdapter).toHaveBeenCalledTimes(1)
  })
})
