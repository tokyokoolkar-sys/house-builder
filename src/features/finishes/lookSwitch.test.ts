// The New look on the shared finish materials (SPEC v21 rule B3): switched in place, back to Classic exactly.
import { MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentLook, useLookStore } from '../../core/look'
import { useUI } from '../../core/ui'
import { stubCanvas } from './canvasStub'
import { surfaceMaterial } from './materials'
import { finishNormalMap } from './normalMaps'

const reset = () => {
  useLookStore.setState({ look: 'classic' })
  useUI.setState({ cameraMode: 'orbit' })
}

beforeEach(reset)
afterEach(() => {
  reset()
  vi.unstubAllGlobals()
})

/** The properties the look changes, read off a material. */
const lookOf = (m: MeshStandardMaterial) => ({
  roughness: m.roughness,
  metalness: m.metalness,
  normalMap: m.normalMap,
  normalScale: [m.normalScale.x, m.normalScale.y],
})

describe('switching the look on a shared material', () => {
  it('a brick wall gets its normal map and New values in New, and every Classic property back after', () => {
    stubCanvas()
    const brick = { kind: 'brick', color: '#a85d4a' } as const
    const classic = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 })
    const material = surfaceMaterial('wall', brick)
    expect(lookOf(material)).toEqual(lookOf(classic))

    useLookStore.setState({ look: 'new' })
    expect(surfaceMaterial('wall', brick)).toBe(material)
    expect(material.normalMap).toBe(finishNormalMap('wall', 'brick'))
    expect(material.normalScale.x).toBe(1)
    expect([material.roughness, material.metalness]).toEqual([0.95, 0])

    useLookStore.setState({ look: 'classic' })
    expect(lookOf(material)).toEqual(lookOf(classic))
  })

  it('a material made while New is drawn starts with New values', () => {
    stubCanvas()
    useLookStore.setState({ look: 'new' })
    const tile = surfaceMaterial('floor', { kind: 'tile', color: '#e8dcc7' })
    expect(tile.normalMap).toBe(finishNormalMap('floor', 'tile'))
    expect(tile.roughness).toBe(0.35)
    expect(tile.metalness).toBe(0)
  })

  it('takes New roughness and metalness where the kind has them, and keeps a surface override', () => {
    useLookStore.setState({ look: 'new' })
    const steel = surfaceMaterial('trim', { kind: 'metal', color: '#6e7a85' })
    expect([steel.roughness, steel.metalness]).toEqual([0.3, 0.7])
    expect(steel.normalMap).toBeNull()
    expect(surfaceMaterial('trim', { kind: 'painted', color: '#f6f1e8' }).roughness).toBe(0.6)
    const overridden = surfaceMaterial('trim', { kind: 'metal', color: '#6e7a86' }, { surface: [0.2, 0.9] })
    expect([overridden.roughness, overridden.metalness]).toEqual([0.2, 0.9])
  })

  it('leaves a plain membrane on a pitched roof plain, with Classic values', () => {
    stubCanvas()
    useLookStore.setState({ look: 'new' })
    const membrane = surfaceMaterial('roof', { kind: 'membrane', color: '#b9ab98' }, { unit: 0.5, plain: true })
    expect(membrane.normalMap).toBeNull()
    expect(membrane.roughness).toBe(0.95)
  })

  it('draws Classic in Plan and Elevation, and the chosen look again in Orbit, on the same material', () => {
    stubCanvas()
    const oak = { kind: 'oak', color: '#be9061' } as const
    useLookStore.setState({ look: 'new' })
    useUI.setState({ cameraMode: 'plan' })
    expect(currentLook()).toBe('classic')
    const material = surfaceMaterial('floor', oak)
    expect(material.normalMap).toBeNull()

    useUI.setState({ cameraMode: 'orbit' })
    expect(currentLook()).toBe('new')
    expect(material.normalMap).toBe(finishNormalMap('floor', 'oak'))
    expect(surfaceMaterial('floor', oak)).toBe(material)
  })
})
