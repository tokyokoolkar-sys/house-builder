import { afterEach, describe, expect, it, vi } from 'vitest'

// The renderer's init is the only part under test: it rejects, as WebGPU does when it cannot start, or it resolves on
// three's WebGL 2 backend, as three does when the WebGPU device fails.
const start = vi.hoisted(() => ({ mode: 'reject' as 'reject' | 'webgl2' | 'webgpu' }))
vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    backend = { isWebGLBackend: start.mode === 'webgl2' }
    init() {
      return start.mode === 'reject' ? Promise.reject(new Error('no adapter')) : Promise.resolve()
    }
  },
}))
// The glass lens's classes extend three's node classes, which the mock above leaves out (lensGPU.test.ts tests them).
const lens = vi.hoisted(() => ({ installLens: vi.fn() }))
vi.mock('../features/glass/lensGPU', () => lens)

import { createWebGPURenderer, webglFallbackUrl } from './webgpuRenderer'

describe('webglFallbackUrl', () => {
  it('sets renderer to webgl and keeps the other parameters', () => {
    expect(webglFallbackUrl('https://example.test/?look=new&renderer=webgpu&fps')).toBe(
      'https://example.test/?look=new&renderer=webgl&fps',
    )
  })

  it('adds renderer=webgl once when there is none', () => {
    expect(webglFallbackUrl('https://example.test/?look=new')).toBe('https://example.test/?look=new&renderer=webgl')
    expect(webglFallbackUrl('https://example.test/')).toBe('https://example.test/?renderer=webgl')
  })

  it('does not add the parameter twice', () => {
    const once = webglFallbackUrl('https://example.test/?renderer=webgl')
    expect(once).toBe('https://example.test/?renderer=webgl')
    expect(webglFallbackUrl(once)).toBe(once)
  })
})

describe('createWebGPURenderer', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reloads on WebGL when init fails', async () => {
    vi.stubGlobal('location', { href: 'https://example.test/?look=new&renderer=webgpu' })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reload = vi.fn()
    void createWebGPURenderer({} as HTMLCanvasElement, false, reload)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(reload).toHaveBeenCalledWith('https://example.test/?look=new&renderer=webgl')
    expect(console.warn).toHaveBeenCalled()
  })

  it("reloads on WebGL when three falls back to its WebGL 2 backend", async () => {
    start.mode = 'webgl2'
    vi.stubGlobal('location', { href: 'https://example.test/?look=new' })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reload = vi.fn()
    void createWebGPURenderer({} as HTMLCanvasElement, false, reload)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(reload).toHaveBeenCalledWith('https://example.test/?look=new&renderer=webgl')
    start.mode = 'reject'
  })

  it('keeps a renderer that started on WebGPU', async () => {
    start.mode = 'webgpu'
    const reload = vi.fn()
    const renderer = await createWebGPURenderer({} as HTMLCanvasElement, false, reload)
    expect(renderer).toBeTruthy()
    expect(reload).not.toHaveBeenCalled()
    // Glass lens: the lens's class goes into a started renderer's library, and only then.
    expect(lens.installLens).toHaveBeenCalledWith(renderer)
    expect(lens.installLens).toHaveBeenCalledTimes(1)
    start.mode = 'reject'
  })
})
