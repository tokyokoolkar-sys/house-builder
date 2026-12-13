// A screen panel's material copies the shared trim material as the look is drawn (SPEC v21 rule B3): a screen made
// in one look has the values that look draws, and a screen made earlier keeps the values it was made with.
import type { MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLookStore } from '../../core/look'
import { useUI } from '../../core/ui'
import { stubCanvas } from '../finishes/canvasStub'
import { surfaceMaterial } from '../finishes/materials'
import { screenMaterial } from './screenMaterial'

const finish = { kind: 'painted', color: '#f6f1e8' } as const

const reset = () => {
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
}

beforeEach(() => {
  stubCanvas()
  reset()
})
afterEach(() => {
  reset()
  vi.unstubAllGlobals()
})

/** The properties the look changes, read off a material. */
const lookOf = (m: MeshStandardMaterial) => ({ roughness: m.roughness, metalness: m.metalness, normalMap: m.normalMap })

describe('a screen panel under the look', () => {
  it('a screen made in each look has the trim values of that look, and one made earlier keeps its own', () => {
    const classic = screenMaterial(finish, 2, 1, 0.25)
    expect(classic.roughness).toBe(0.85)
    expect(lookOf(classic)).toEqual(lookOf(surfaceMaterial('trim', finish)))

    useLookStore.setState({ look: 'new' })
    const made = screenMaterial(finish, 2, 1, 0.25)
    expect(made.roughness).toBe(0.6)
    expect(lookOf(made)).toEqual(lookOf(surfaceMaterial('trim', finish)))
    expect(lookOf(classic).roughness).toBe(0.85)

    useLookStore.setState({ look: 'classic' })
    const back = screenMaterial(finish, 2, 1, 0.25)
    expect(back.roughness).toBe(0.85)
    expect(lookOf(back)).toEqual(lookOf(surfaceMaterial('trim', finish)))
    expect(lookOf(made).roughness).toBe(0.6)
  })
})
