// One line of each sort is drawn with the first pictures, and is gone after them.
import { Object3D } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { LinesAhead } from './LinesAhead'

vi.mock('./Line', () => ({
  Line: ({ lineWidth, dashed, depthTest }: { lineWidth: number; dashed: boolean; depthTest: boolean }) => <object3D name="line" userData={{ lineWidth, dashed, depthTest }} />,
}))

let rig: Rig
afterEach(() => rig.unmount())

it('draws them solid and dashed, over all and behind things, with no width, for a few pictures only', async () => {
  rig = await mountScene(<LinesAhead />)
  const lines = () => rig.find((o): o is Object3D => o.name === 'line').map(({ userData: { lineWidth, dashed, depthTest } }) => `${lineWidth} ${dashed} ${depthTest}`)
  await rig.frame()
  expect(lines()).toEqual(['0 false false', '0 false true', '0 true false', '0 true true'])
  for (let i = 0; i < 4; i++) await rig.frame()
  expect(lines()).toEqual([])
})
