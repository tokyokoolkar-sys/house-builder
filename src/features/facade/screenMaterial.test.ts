// A screen's holes must stay on the screen: its material is its own copy, never the cached trim material that frames
// and door leaves of the same finish share, and its hole tile repeats across the panel (found in the browser, 2026-12-13).
import { RepeatWrapping } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { surfaceMaterial } from '../finishes/materials'
import { screenMaterial } from './screenMaterial'

const finish = { kind: 'painted', color: '#7a5c3e' } as const

describe('screenMaterial', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is a copy, leaving the shared trim material without holes, and repeats its tile', () => {
    // The node test runner has no page; a canvas that draws nothing is enough for the texture.
    const context = { fillRect() {}, beginPath() {}, arc() {}, fill() {}, fillStyle: '', globalCompositeOperation: '' }
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) })
    const shared = surfaceMaterial('trim', finish)
    const screen = screenMaterial(finish, 4, 2.5, 0.1)
    expect(screen).not.toBe(shared)
    expect(shared.alphaMap).toBeNull()
    expect(shared.alphaTest).toBe(0)
    expect(screen.alphaMap?.wrapS).toBe(RepeatWrapping)
    expect(screen.alphaMap?.wrapT).toBe(RepeatWrapping)
    expect(screen.alphaMap?.repeat.x).toBeCloseTo(40)
    expect(screen.alphaMap?.repeat.y).toBeCloseTo(25)
  })
})
