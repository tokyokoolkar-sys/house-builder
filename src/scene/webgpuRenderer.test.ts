import { afterEach, describe, expect, it, vi } from 'vitest'

// The renderer's init is the only part under test: it rejects, as WebGPU does when it cannot start.
vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    init() {
      return Promise.reject(new Error('no adapter'))
    }
  },
}))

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
})
