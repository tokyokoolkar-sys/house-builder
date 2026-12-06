// An upper wall stands on the slab's thickness even where no room puts a slab under it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith, wall } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallsLayer } from './WallsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

describe('the slab under a wall with no floor', () => {
  let rig: Rig
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))

  /** A ground wall, and one on the level above standing on it with no room around it. */
  async function open() {
    const doc = docWith({ g: [0, 0, 4, 0] })
    doc.levels.push({ id: 'up', height: WALL_HEIGHT })
    doc.walls.u = { ...wall('u', [0, 0, 4, 0]), levelId: 'up' }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'up' })
    rig = await mountScene(<WallsLayer />)
  }

  const boxes = () =>
    rig
      .find(isMesh)
      .filter((m) => Array.isArray(m.material))
      .map(worldBox)

  it('fills the slab-thick gap between the wall below and the wall above', async () => {
    await open()
    const all = boxes()
    const lowest = Math.min(...all.filter((b) => b.max.y > WALL_HEIGHT + 1e-6).map((b) => b.min.y))
    expect(lowest).toBeCloseTo(WALL_HEIGHT, 6)
    // Nothing is left open: some mesh covers every height up to the upper floor.
    const covered = all.some((b) => b.min.y <= WALL_HEIGHT + 1e-6 && b.max.y >= WALL_HEIGHT + SLAB_THICKNESS - 1e-6)
    expect(covered).toBe(true)
  })

  it('gives a ground wall nothing below the ground', async () => {
    await open()
    expect(Math.min(...boxes().map((b) => b.min.y))).toBeCloseTo(0, 6)
  })
})
