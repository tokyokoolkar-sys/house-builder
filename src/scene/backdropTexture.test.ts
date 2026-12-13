// The backdrop's texture is made once and kept (see backdropTexture.ts): every mount gets the same one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backdropTexture } from './backdropTexture'

// A canvas for node: the radial gradient is the only drawing call the texture needs a return value from.
const stubDocument = () => {
  const gradient = { addColorStop: () => {} }
  const context = new Proxy({ createRadialGradient: () => gradient } as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? (() => {}),
  })
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) })
}

beforeEach(stubDocument)
afterEach(() => vi.unstubAllGlobals())

describe('the backdrop texture', () => {
  it('is the same object on every call, so a remount makes no new texture', () => {
    const first = backdropTexture()
    expect(backdropTexture()).toBe(first)
    expect(backdropTexture()).toBe(first)
  })
})
