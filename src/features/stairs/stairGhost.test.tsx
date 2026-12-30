// The stair under the pointer (SPEC v55 rules 21 and 24): in its own colours with a light line round it, red where it cannot stand.
import { act, useState } from 'react'
import { Mesh, type Material, type MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import type { StairStyle } from '../../core/types'
import { giMeshes, glassPanes } from '../../scene/gi/giSource'
import { useGhostMeshes } from '../../scene/highlight/ghostMeshes'
import { mount, scene, unmount } from '../sizes/pointerHarness'
import type { Drawn } from '../stairStyles/ghost'
import { StairAhead } from './StairAhead'
import { StairParts } from './StairParts'

afterEach(async () => void (await unmount()))

const show = (style: StairStyle | undefined, look: Drawn) =>
  mount(<StairParts stair={{ at: { x: 0, z: 0 }, dir: 0, width: 1, handrail: 'both', ...(style && { style }) }} height={3} base={0} look={look} />)
const outlined = () => useGhostMeshes.getState().meshes
const colour = ({ material }: { material: unknown }) => `#${(material as MeshStandardMaterial).color.getHexString()}`

describe.each<StairStyle | undefined>(['classic', 'steelWood', 'glass', 'plaster', undefined])('a stair in the hand, %s', (style) => {
  it('is see-through in its own colours, has the line round it, and lights nothing', async () => {
    await show(style, 'ghost')
    expect(outlined().length).toBeGreaterThan(0)
    for (const mesh of outlined()) {
      expect([COLOR_POP, COLOR_INVALID]).not.toContain(colour(mesh))
      expect((mesh.material as Material).transparent).toBe(true)
    }
    expect(giMeshes(scene())).toEqual([])
    expect(glassPanes(scene())).toEqual([])
    await act(unmount)
    expect(outlined()).toEqual([])
  })

  it('has no line round it where it is red, nor once it is placed', async () => {
    for (const look of ['invalid', 'solid'] as const) {
      await show(style, look)
      expect(outlined()).toEqual([])
      await unmount()
    }
  })
})

it('a stair whose shaders are made ahead leaves the line round the one in the hand alone, as it comes and as it goes', async () => {
  // Drawn once: a hand that is still draws it no second time.
  const held = (
    <group name="held">
      <StairParts stair={{ at: { x: 0, z: 0 }, dir: 0, width: 1, handrail: 'both' }} height={3} base={0} look="ghost" />
    </group>
  )
  let ahead: (there: boolean) => void = () => {}
  function Both() {
    const [there, setThere] = useState(false)
    ahead = setThere
    return <>{held}{there ? <StairAhead look="glass" /> : null}</>
  }
  await mount(<Both />)
  const own = new Set<unknown>()
  scene().getObjectByName('held')!.traverse((object) => void (object instanceof Mesh && own.add(object)))
  const lined = () => [outlined().length, outlined().filter((mesh) => own.has(mesh)).length]
  expect(own.size).toBeGreaterThan(0)
  expect(lined()).toEqual([own.size, own.size])
  for (const there of [true, false]) {
    await act(async () => ahead(there))
    expect(lined()).toEqual([own.size, own.size])
  }
})
