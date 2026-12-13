// The renderer choice (ROADMAP B4): WebGPU only with ?renderer=webgpu and a browser that has it, read once.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readRendererChoice } from './renderer'

describe('readRendererChoice', () => {
  it('is WebGL without the parameter', () => {
    expect(readRendererChoice('', true)).toBe('webgl')
    expect(readRendererChoice('?look=new&fps', true)).toBe('webgl')
  })

  it('is WebGPU with renderer=webgpu where the browser has it', () => {
    expect(readRendererChoice('?renderer=webgpu', true)).toBe('webgpu')
    expect(readRendererChoice('?look=new&renderer=webgpu&fps', true)).toBe('webgpu')
  })

  it('is WebGL for any other value', () => {
    for (const value of ['webgl', 'WebGPU', 'gpu', '']) expect(readRendererChoice(`?renderer=${value}`, true)).toBe('webgl')
  })

  it('is WebGL when the browser has no WebGPU', () => {
    expect(readRendererChoice('?renderer=webgpu', false)).toBe('webgl')
  })
})

describe('rendererChoice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  const fresh = async () => (await import('./renderer')).rendererChoice

  it('reads the page URL and navigator.gpu', async () => {
    vi.stubGlobal('location', { search: '?renderer=webgpu' })
    vi.stubGlobal('navigator', { gpu: {} })
    expect((await fresh())()).toBe('webgpu')
  })

  it('is WebGL with no navigator.gpu', async () => {
    vi.stubGlobal('location', { search: '?renderer=webgpu' })
    vi.stubGlobal('navigator', {})
    expect((await fresh())()).toBe('webgl')
  })

  it('is WebGL without the parameter', async () => {
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('navigator', { gpu: {} })
    expect((await fresh())()).toBe('webgl')
  })

  it('keeps the first answer for the page load', async () => {
    vi.stubGlobal('location', { search: '?renderer=webgpu' })
    vi.stubGlobal('navigator', { gpu: {} })
    const choice = await fresh()
    expect(choice()).toBe('webgpu')
    vi.stubGlobal('location', { search: '' })
    expect(choice()).toBe('webgpu')
  })
})
