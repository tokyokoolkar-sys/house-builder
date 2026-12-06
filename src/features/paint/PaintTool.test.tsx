// Painting on storeys: only the active level's walls, with the preview standing on that level.
import { act } from 'react'
import { Mesh, MeshBasicMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig, type World } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { PaintLayer } from './PaintTool'

const GROUND = 2.5
/** level 1's floor: the ground's wall height plus the 0.2 m slab on its wall tops */
const BASE = GROUND + 0.2
const HEIGHT = 2.7

/** A 2.5 m ground with wall `g`, and a 2.7 m level 'l1' with a straight wall `u` and a curved one `c`. */
function twoStoreys(): HouseDoc {
  const doc = docWith({
    g: [-4, -3, 4, -3],
    u: [-4, 3, 4, 3],
    c: [-4, 7, 4, 7],
  })
  doc.levels = [
    { id: 'ground', height: GROUND },
    { id: 'l1', height: HEIGHT },
  ]
  doc.walls.u.levelId = 'l1'
  doc.walls.c.levelId = 'l1'
  doc.walls.c.bulge = 1
  return doc
}

let rig: Rig

const patches = () =>
  rig.find(isMesh).filter((m): m is Mesh => m.material instanceof MeshBasicMaterial && m.material.opacity === 0.7)

const onGround: World = [1, GROUND, -3]
const onUpper: World = [1, BASE + HEIGHT, 3]

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(twoStoreys())
  useUI.setState({
    tool: 'paint',
    selection: null,
    cutaway: 'up',
    activeLevelId: 'l1',
    paintFinish: { kind: 'plaster', color: 'sage' },
  })
  rig = await mountScene(
    <>
      <WallsLayer />
      <PaintLayer />
    </>,
  )
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('paint per level', () => {
  it("stands the preview on the hovered wall's level", async () => {
    await rig.send('Move', onUpper)
    const box = worldBox(patches()[0])
    expect(box.min.y).toBeCloseTo(BASE)
    expect(box.max.y).toBeCloseTo(BASE + HEIGHT)
  })

  it('stands the strip of a curved wall on its level too', async () => {
    // The head of the arc, one metre north of the chord.
    await rig.send('Move', [0, BASE + HEIGHT, 6.02])
    const box = worldBox(patches()[0])
    expect(box.min.y).toBeCloseTo(BASE)
    expect(box.max.y).toBeCloseTo(BASE + HEIGHT)
  })

  it('paints the active level, and nothing below it', async () => {
    await rig.send('Move', onGround)
    await rig.click(onGround)
    expect(patches()).toHaveLength(0)
    expect(useHouse.getState().past).toHaveLength(0)
    await rig.click(onUpper)
    const { walls } = useHouse.getState().doc
    expect(Object.values(walls.u.finish)).toContainEqual({
      kind: 'plaster',
      color: 'sage',
    })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Paint wall'])
  })

  it('drops the preview when the level changes under a still pointer', async () => {
    await rig.send('Move', onUpper)
    expect(patches()).toHaveLength(1)
    await act(async () => useUI.getState().setActiveLevel('ground'))
    expect(patches()).toHaveLength(0)
  })
})
