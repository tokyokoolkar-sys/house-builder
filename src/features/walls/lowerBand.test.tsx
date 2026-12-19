// The lower band: a second finish on one side of a wall, from its floor up to the band's height.
import { act } from 'react'
import { Mesh, MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { LowerBand, Opening, Side, Wall, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { arcLength, arcOf } from './arc'
import { prismSurfaces, prismTriangles, wallPrisms } from './footprint'
import { bandSplits, finishesAt, wallBoxes } from './wallShape'
import { addOpening, docWith, wall as plainWall } from './testDocs'
import { isMesh, mountScene, type Rig } from './testRig'
import { WallsLayer } from './WallsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const BRICK: WallFinish = { kind: 'brick', color: '#a85d42' }
const SAGE: WallFinish = { kind: 'plaster', color: 'sage' }
const band = (height: number, finish = BRICK): LowerBand => ({ height, finish })

/** A 4 m wall, sage on both sides, with the bands given. */
function banded(bands: Partial<Record<Side, LowerBand>>, ends: [number, number, number, number] = [0, 0, 4, 0], bulge = 0): Wall {
  return { ...plainWall('w', ends), bulge, finish: { left: SAGE, right: SAGE }, band: bands }
}

const rounded = (boxes: ReturnType<typeof wallBoxes>) =>
  boxes.map((b) => [b.from, b.to, b.bottom, b.top].map((v) => Math.round(v * 1000) / 1000))

describe('where a wall is cut for its bands', () => {
  it('has no cut without a band, so the boxes are exactly the old ones', () => {
    const w = plainWall('w', [0, 0, 4, 0])
    expect(bandSplits(w)).toEqual([])
    expect(wallBoxes(4, [], WALL_HEIGHT, [0, 0], 0, bandSplits(w))).toEqual(wallBoxes(4, [], WALL_HEIGHT, [0, 0]))
  })

  it('cuts a box at the band top, and at each side\'s own height', () => {
    const w = banded({ left: band(1), right: band(1.5) })
    expect(rounded(wallBoxes(4, [], WALL_HEIGHT, [0, 0], 0, bandSplits(w)))).toEqual([
      [0, 4, 0, 1],
      [0, 4, 1, 1.5],
      [0, 4, 1.5, 3],
    ])
  })

  it('draws a band taller than the cut wall as the whole of it', () => {
    const w = banded({ left: band(2) })
    const boxes = wallBoxes(4, [], 0.6, [0, 0], 0, bandSplits(w))
    expect(rounded(boxes)).toEqual([[0, 4, 0, 0.6]])
    expect(finishesAt(w, boxes[0].top).left).toBe(BRICK)
  })

  it('lets an opening cut through the band, and the band continue beside and above its sill', () => {
    const w = banded({ left: band(1) })
    const window: Opening = { ...addOpening(docWith({}), 'o', 'w', 2, 'windowSmall').openings.o }
    // The window's sill is at 1.2 m: over the band, so the band runs on whole under it.
    expect(rounded(wallBoxes(4, [window], WALL_HEIGHT, [0, 0], 0, bandSplits(w)))).toEqual([
      [0, 1.6, 0, 1],
      [0, 1.6, 1, 3],
      [1.6, 2.4, 0, 1],
      [1.6, 2.4, 1, 1.2],
      [1.6, 2.4, 2, 3],
      [2.4, 4, 0, 1],
      [2.4, 4, 1, 3],
    ])
    // A door crossing the band's top is cut through it: nothing stands in the hole.
    const door = addOpening(docWith({}), 'd', 'w', 2, 'door').openings.d
    const pieces = rounded(wallBoxes(4, [door], WALL_HEIGHT, [0, 0], 0, bandSplits(w)))
    expect(pieces).toContainEqual([1.55, 2.45, 2.1, 3])
    expect(pieces.filter(([from, to]) => from === 1.55 && to === 2.45)).toHaveLength(1)
  })

  it('measures the band from the wall\'s own floor, in a tall wall\'s upper stretch too', () => {
    const w = banded({ right: band(1) })
    // The stretch from 2 m up has no band at all: nothing is cut, and it shows the side finish.
    const upper = wallBoxes(4, [], 5, [0, 0], 2, bandSplits(w))
    expect(rounded(upper)).toEqual([[0, 4, 2, 5]])
    expect(finishesAt(w, upper[0].top).right).toBe(SAGE)
  })
})

describe('finishesAt', () => {
  it('gives a side its band up to the band top and its finish above', () => {
    const w = banded({ left: band(1) })
    expect(finishesAt(w, 1).left).toBe(BRICK)
    expect(finishesAt(w, 1.0000001).left).toBe(BRICK)
    expect(finishesAt(w, 1.3).left).toBe(SAGE)
  })

  it('keeps the sides independent', () => {
    const w = banded({ left: band(1) })
    expect(finishesAt(w, 0.5)).toEqual({ left: BRICK, right: SAGE })
  })
})

describe('a curved wall with a band', () => {
  const curve = (bands: Partial<Record<Side, LowerBand>>) => banded(bands, [0, 0, 4, 0], 1)
  const surfaces = (w: Wall) => prismSurfaces(wallPrisms(w, [], WALL_HEIGHT, [0, 0]), w)
  const key = (f: WallFinish) => `${f.kind}:${f.color}`

  it('puts the band finish on its own side only, below the band top', () => {
    const w = curve({ left: band(1) })
    const bySurface = new Map(surfaces(w).map((s) => [key(s.finish), s]))
    const brick = bySurface.get(key(BRICK))!
    const heights = brick.positions.filter((_, i) => i % 3 === 1)
    expect(Math.max(...heights)).toBeCloseTo(1)
    expect(Math.min(...heights)).toBeCloseTo(0)
    // The sage that is left runs the whole height on the right and above the band on the left.
    const sage = bySurface.get(key(SAGE))!
    expect(Math.max(...sage.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(3)
  })

  it('draws the same triangles with no band as before, in the old three groups', () => {
    const w = curve({})
    const old = prismTriangles(wallPrisms(w, [], WALL_HEIGHT, [0, 0]))
    const total = surfaces(w).reduce((sum, s) => sum + s.positions.length, 0)
    expect(total).toBe(old.reduce((sum, group) => sum + group.length, 0))
    expect(surfaces(w).map((s) => key(s.finish)).sort()).toEqual([key(DEFAULT_FINISH.wall()), key(SAGE)].sort())
  })

  it('lays u along the arc, continuously, and v as height', () => {
    const w = curve({ left: band(1) })
    const sage = surfaces(w).find((s) => key(s.finish) === key(SAGE))!
    const us = sage.uvs.filter((_, i) => i % 2 === 0)
    // From one end of the arc to the other, not the chord; v19: along each face's own arc, at its own radius, so the
    // longest run is the outer face's (sage is on both faces).
    const arc = arcOf(w)!
    const radii = sage.positions.flatMap((_, i) => (i % 3 === 0 ? [Math.hypot(sage.positions[i] - arc.center.x, sage.positions[i + 2] - arc.center.z)] : []))
    expect(Math.max(...us)).toBeCloseTo((arcLength(w) * Math.max(...radii)) / arc.radius, 2)
    expect(arcLength(w)).toBeGreaterThan(4.5)
    expect(Math.min(...us)).toBeCloseTo(0, 1)
    const vs = sage.uvs.filter((_, i) => i % 2 === 1)
    expect(Math.max(...vs)).toBeCloseTo(3)
  })
})

describe('a wall with a band, drawn', () => {
  let rig: Rig
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))

  async function open(w: Wall) {
    const doc = docWith({})
    doc.walls.w = w
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', activeLevelId: 'ground' })
    rig = await mountScene(<WallsLayer />)
  }

  /** The wall's meshes: they have a material for each finish, where the ground catcher has one. */
  const wallMeshes = () => rig.find(isMesh).filter((m) => Array.isArray(m.material))

  /** The meshes of the wall with the finish their +z (right) and -z (left) faces wear. */
  const faces = () =>
    wallMeshes().map((m) => {
      const materials = m.material as MeshStandardMaterial[]
      m.geometry.computeBoundingBox()
      return { right: materials[4].color.getHexString(), left: materials[5].color.getHexString(), top: m.geometry.boundingBox!.max.y + m.position.y }
    })

  it('splits a straight wall at the band and gives each piece its finish', async () => {
    await open(banded({ left: band(1) }))
    const pieces = faces().sort((a, b) => a.top - b.top)
    expect(pieces).toHaveLength(2)
    expect(pieces[0].left).toBe('a85d42')
    expect(pieces[1].left).toBe('9db08c')
    // The right side has no band: sage all the way.
    expect(pieces.map((p) => p.right)).toEqual(['9db08c', '9db08c'])
  })

  it('draws one mesh per box, as before, when there is no band', async () => {
    await open({ ...plainWall('w', [0, 0, 4, 0]) })
    expect(faces()).toHaveLength(1)
  })

  it('v42 (SPEC v42 P1): a lone wall\'s ends and top wear side A at each height, its band below; its bottom stays chalk', async () => {
    await open(banded({ left: band(1), right: band(1, SAGE) }))
    const colours = wallMeshes()
      .map((mesh) => (mesh.material as MeshStandardMaterial[]).map((m) => m.color.getHexString()))
      .sort((p, q) => (p[0] < q[0] ? -1 : 1))
    const sage = new MeshStandardMaterial({ color: '#9db08c' }).color.getHexString()
    // The box under the band's top: its ends brick, its top (under the rest of the wall) chalk.
    expect(colours).toContainEqual(['a85d42', 'a85d42', 'f3efe6', 'f3efe6', expect.any(String), 'a85d42'])
    // The box over it: its ends and its top side A's sage.
    expect(colours).toContainEqual([sage, sage, sage, 'f3efe6', expect.any(String), sage])
  })

  it('gives each curved wall prism its own finish too', async () => {
    await open(banded({ left: band(1) }, [0, 0, 4, 0], 1))
    const [mesh] = wallMeshes()
    const colours = (mesh.material as MeshStandardMaterial[]).map((m) => m.color.getHexString())
    expect(colours).toContain('a85d42')
    expect(colours).toContain('9db08c')
  })

  it('is still picked and selected as one wall', async () => {
    await open(banded({ left: band(1) }))
    for (const mesh of wallMeshes()) expect(mesh.raycast).toBe(Mesh.prototype.raycast)
    await act(async () => useUI.getState().setSelection({ kind: 'wall', id: 'w' }))
    const glowing = wallMeshes().map((m) => (m.material as MeshStandardMaterial[])[5].emissiveIntensity)
    expect(glowing.every((g) => g === 0)).toBe(true)
  })
})
