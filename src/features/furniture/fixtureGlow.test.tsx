// v21: a fixture's lit part glows in New only (SPEC v21 L4, L5): Classic draws the whole body in its finish.
import { act } from 'react'
import { Mesh, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { mountRig, type RigRoot } from '../../scene/camera/rigHarness'
import { surfaceMaterial } from '../finishes/materials'
import { FurnitureMeshes } from './FurnitureMeshes'
import { defaultFurnitureFinish, newFurniture } from './furnitureKinds'
import { MARKED } from '../../scene/atmosphere/glow'
import { LIGHT_COLOR, LIGHT_GLOW, LIGHT_MATERIAL } from './lights'

let rig: RigRoot

beforeEach(async () => {
  useUI.setState({ cameraMode: 'orbit', activeLevelId: 'ground' })
  useLookStore.setState({ look: 'classic' })
  const doc = emptyDoc()
  doc.furniture.lamp = { ...newFurniture('table-lamp', { x: 0, z: 0 }, 'ground'), id: 'lamp' }
  doc.furniture.bed = { ...newFurniture('bed-double', { x: 2, z: 0 }, 'ground'), id: 'bed' }
  useHouse.getState().load(doc)
  rig = await mountRig(<FurnitureMeshes />)
})
afterEach(async () => {
  await rig.unmount()
  useLookStore.setState({ look: 'classic' })
  useHouse.getState().load(emptyDoc())
})

/** the piece's mesh, told by where it stands: the lamp at x 0, the bed at x 2 */
const meshOf = (id: 'lamp' | 'bed'): Mesh => {
  const x = id === 'lamp' ? 0 : 2
  let found: Mesh | undefined
  rig.state().scene.traverse((o) => {
    if (o instanceof Mesh && o.position.x === x) found = o
  })
  if (!found) throw new Error('no mesh for ' + id)
  return found
}

describe('a fixture in each look', () => {
  it('is one material in Classic, its finish, with no glow', () => {
    const material = meshOf('lamp').material
    expect(Array.isArray(material)).toBe(false)
    expect(material).toBe(surfaceMaterial('trim', defaultFurnitureFinish('table-lamp')))
    expect((material as MeshStandardMaterial).emissive.getHex()).toBe(0)
  })

  it('glows in New through its lit part, one shared warm material; other pieces do not change', async () => {
    await act(async () => useLookStore.setState({ look: 'new' }))
    const material = meshOf('lamp').material as MeshStandardMaterial[]
    expect(Array.isArray(material)).toBe(true)
    expect(material[0]).toBe(surfaceMaterial('trim', defaultFurnitureFinish('table-lamp')))
    expect(material[1]).toBe(LIGHT_MATERIAL)
    expect(LIGHT_MATERIAL.emissive.getHexString()).toBe(LIGHT_COLOR.slice(1))
    expect(LIGHT_MATERIAL.emissiveIntensity).toBe(LIGHT_GLOW)
    // v51: marked to glow whole (scene/atmosphere/glow.ts), and still solid.
    expect(LIGHT_MATERIAL).toMatchObject({ ...MARKED, opacity: 2, transparent: false, depthWrite: true })
    expect(Array.isArray(meshOf('bed').material)).toBe(false)
    // and back to Classic
    await act(async () => useLookStore.setState({ look: 'classic' }))
    expect(Array.isArray(meshOf('lamp').material)).toBe(false)
  })
})
