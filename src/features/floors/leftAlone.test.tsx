// v57 (letting go in time): houses changed by their walls, openings, floors, rooms, voids and stairs draw what they draw when nothing
// was kept (leftAloneKit.tsx).
import { act } from 'react'
import type { Mesh } from 'three'
import { expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc } from '../../core/types'
import { at, docWith } from '../walls/testDocs'
import { mountScene } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'
import { HOUSE_STEPS, leavesAlone } from './leftAloneKit'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

leavesAlone(Object.keys(HOUSE_STEPS), 6, 40)

it('a floor sunk into the ground opens the floor of its room, and closes it when it goes', async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(docWith({ n: [0, 0, 4, 0], e: [4, 0, 4, 4], s: [4, 4, 0, 4], w: [0, 4, 0, 0] }))
  const rig = await mountScene(<FloorsLayer />)
  /** the area of the ground storey's room floors */
  const area = () =>
    rig
      .find((o): o is Mesh => (o as Mesh).isMesh && (o.userData.pick?.room as { levelId?: string } | undefined)?.levelId === 'ground' && o.userData.pick.part === 'floor')
      .reduce((sum, { geometry: { index, attributes } }) => {
        const p = attributes.position
        const corner = (k: number) => (index ? index.getX(k) : k)
        for (let k = 0; k < (index?.count ?? p.count); k += 3) {
          const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)]
          sum += Math.abs((p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)) - (p.getX(c) - p.getX(a)) * (p.getZ(b) - p.getZ(a))) / 2
        }
        return sum
      }, 0)
  const whole = area()
  const commit = (step: (d: HouseDoc) => void) => act(async () => useHouse.getState().commit('a floor', step))
  await commit((d) => void (d.floors.pit = { id: 'pit', levelId: 'ground', nodes: [at(1, 1), at(2.5, 1), at(2.5, 2), at(1, 2)], height: -0.4, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() } as FloorShape))
  expect(whole - area()).toBeCloseTo(1.5, 3)
  await commit((d) => void delete d.floors.pit)
  expect(area()).toBeCloseTo(whole, 6)
  await rig.unmount()
})
