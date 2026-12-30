// v46 (SPEC v46 rule 26): the group ghost draws a blended floor's landed shape once placed, never placed twice.
import { Box3, InstancedMesh, type MeshBasicMaterial, type MeshStandardMaterial } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID } from '../core/constants'
import { DEFAULT_FINISH } from '../core/finishes'
import { extractGroup, insertClip, type Clip } from '../core/group'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { stairRise } from '../core/levels'
import { placePoint, type Placement } from '../core/placement'
import { styledStair } from '../core/stairStyles'
import type { FloorShape, HouseDoc, Railing, Selection, Stair, StairStyle, Vec2 } from '../core/types'
import { RailingMeshes } from '../features/railings/RailingMeshes'
import { StairMeshes } from '../features/stairs/StairMeshes'
import { StairParts } from '../features/stairs/StairParts'
import { addWall, at, house } from '../features/voids/testDocs'
import { addOpening, docWith } from '../features/walls/testDocs'
import { isMesh, mountScene, type Rig } from '../features/walls/testRig'
import { CUT_WAITS } from '../features/shapes/cutLook'
import { newShape } from '../features/shapes/shapeRules'
import { heldShape } from './group/heldLook'
import { GroupGhost } from './GroupGhost'
import { useGhostMeshes } from './highlight/ghostMeshes'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const floor = (id: string, nodes: Vec2[], extra: Partial<FloorShape> = {}): FloorShape => ({ id, levelId: 'ground', nodes, finish: DEFAULT_FINISH.floor('paving'), height: 0.6, sideFinish: DEFAULT_FINISH.wall(), smoothBlend: true, roundness: 1, ...extra })

let rig: Rig
afterEach(async () => {
  await rig?.unmount()
})

describe('the group ghost of a blended floor', () => {
  it('traces its rounded shape where it lands, placed once', async () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4))
    useHouse.getState().load(doc)
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'floor', id: 'b' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} replaces />)
    const plates = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 5)
    // An arc of radius 1 at each corner, in steps of at most 3 degrees: far more than its 4 edges.
    expect(plates.length).toBeGreaterThan(20)
    const box = plates.reduce((all, plate) => all.union(new Box3().setFromObject(plate)), new Box3())
    expect(box.min.x).toBeCloseTo(10 - 0.04, 1)
    expect(box.max.x).toBeCloseTo(14 + 0.04, 1)
    expect(box.min.z).toBeCloseTo(6 - 0.04, 1)
    expect(box.max.z).toBeCloseTo(10 + 0.04, 1)
  })

  it('with Smooth blend off, traces its 4 edges as before', async () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4), { smoothBlend: undefined })
    useHouse.getState().load(doc)
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'floor', id: 'b' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} replaces />)
    expect(rig.find(isMesh).filter((mesh) => mesh.renderOrder === 5)).toHaveLength(4)
  })
})

describe('the group ghost of a stair and a railing (SPEC v55 rule 21)', () => {
  const stair: Stair = { id: 's', levelId: 'ground', at: { x: -1, z: 0 }, dir: 0, width: 1, bends: [{ steps: 8, turn: 'right' }], handrail: 'both', railing: true, finish: DEFAULT_FINISH.stair() }
  const railing: Railing = { id: 'r', levelId: 'ground', nodes: [{ x: 1, z: 2 }, { x: 3, z: 2 }], kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() }
  const clipOf = (picked: Stair, ...others: Selection[]) => {
    const doc = house()
    doc.stairs.s = picked
    doc.railings.r = railing
    useHouse.getState().load(doc)
    return extractGroup(useHouse.getState().doc, [{ kind: 'stair', id: 's' }, ...others]).clip
  }
  /** what is drawn, without the plane the pointer is read on */
  const parts = (own: Rig) => own.find(isMesh).filter((mesh) => !(mesh.material as MeshBasicMaterial).isMeshBasicMaterial)
  const boxOf = (own: Rig) => parts(own).reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
  const rounded = ({ min, max }: Box3) => [...min.toArray(), ...max.toArray()].map((v) => Number(v.toFixed(3)))

  it.each([
    ['Plain, slid', stair, { centre: { x: 0, z: 0 }, offset: { x: 5, z: 6 } }],
    ['White classic, slid', styledStair(stair, 'classic'), { centre: { x: 0, z: 0 }, offset: { x: 5, z: 6 } }],
    ['turned a quarter', stair, { centre: { x: 2, z: 1 }, angle: Math.PI / 2 }],
    ['mirrored', stair, { centre: { x: 2, z: 1 }, mirror: 'x' }],
  ] as [string, Stair, Placement][])('draws the stair where it lands: %s', async (_, picked, placement) => {
    rig = await mountScene(<GroupGhost clip={clipOf(picked)} placement={placement} invalid={false} />)
    const drawn = rounded(boxOf(rig))
    await rig.unmount()
    const dir = placement.angle ? 1 : placement.mirror ? 2 : 0
    const bends = placement.mirror ? [{ steps: 8, turn: 'left' as const }] : picked.bends
    rig = await mountScene(<StairParts stair={{ ...picked, at: placePoint(picked.at, placement), dir, bends }} height={stairRise(useHouse.getState().doc, picked)} base={0} look="ghost" />)
    expect(drawn).toEqual(rounded(boxOf(rig)))
  })

  it('draws the railing beside it, one light line round both, and lets go of the line', async () => {
    const clip = clipOf(stair, { kind: 'railing', id: 'r' })
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} />)
    const lined = useGhostMeshes.getState().meshes
    expect(lined).toHaveLength(parts(rig).length)
    const box = lined.reduce((all, mesh) => all.union(new Box3().setFromObject(mesh)), new Box3())
    expect(box.max.x).toBeGreaterThan(2.9)
    expect(box.max.z).toBeGreaterThan(8)
    await rig.unmount()
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })

  it.each([undefined, 'classic'] as const)('is red all over where it cannot stand, style %s', async (style) => {
    const clip = clipOf(style ? styledStair(stair, style) : stair, { kind: 'railing', id: 'r' })
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid />)
    const colours = new Set(parts(rig).map((mesh) => `#${(mesh.material as MeshStandardMaterial).color.getHexString()}`))
    expect([...colours]).toEqual([COLOR_INVALID])
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })

  it('slides without building the stair or the railing anew', async () => {
    const clip = clipOf(stair, { kind: 'railing', id: 'r' })
    const at = (x: number) => <GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x, z: 6 } }} invalid={false} />
    rig = await mountScene(at(0))
    const before = parts(rig).map((mesh) => mesh.geometry.uuid)
    const { x } = boxOf(rig).min
    await rig.render(at(1.5))
    expect(parts(rig).map((mesh) => mesh.geometry.uuid)).toEqual(before)
    expect(boxOf(rig).min.x).toBeCloseTo(x + 1.5, 6)
  })

  /** the ghost as the pointer has it: `landed` as PlacingLayer and the drag work it out */
  const held = (clip: Clip, placement: Placement, replaces: boolean) => {
    const landing = insertClip(useHouse.getState().doc, clip, placement, replaces ? { replace: true } : { freshIds: true })
    if ('error' in landing) throw new Error(landing.error)
    return { landing, ghost: <GroupGhost clip={clip} placement={placement} invalid={false} landed={landing} replaces={replaces} /> }
  }
  /** each mesh's vertices, how many times it stands there, and its box, in an order of its own */
  const drawnBy = (own: Rig) =>
    parts(own)
      .map((mesh) => [mesh.geometry.getAttribute('position').count, mesh instanceof InstancedMesh ? mesh.count : 1, ...rounded(new Box3().setFromObject(mesh))].join(' '))
      .sort()
  /** a wall square across x with a door over z = 0 */
  const doorway = (x: number): HouseDoc => {
    const doc = docWith({})
    addWall(doc, 'x', 'ground', at(x, -2), at(x, 2))
    Object.assign(addOpening(doc, 'o', 'x', 2).openings.o, { width: 1.4, height: 2.6 })
    return doc
  }
  /** one storey, so no hole; a wall along z = 0 and, 6 m on, the same again where `copy` is set */
  const lone = (copy = false): HouseDoc => {
    const doc = docWith({})
    addWall(doc, 'w', 'ground', at(-4, 0), at(4, 0))
    if (copy) doc.repeats.p = { id: 'p', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: 6 }, count: 2 }
    return doc
  }
  const flight = (z: number, style?: StairStyle): Stair => {
    const straight: Stair = { ...stair, at: at(-2.5, z), bends: [], handrail: 'auto' }
    return style ? styledStair(straight, style) : straight
  }
  const fence = (z: number, more: Partial<Railing>): Railing => ({ ...railing, nodes: [at(-3, z), at(0, z)], ...more })
  const slid = (z: number): Placement => ({ centre: at(0, 0), offset: at(0, z) })
  const own = { kind: 'stair', id: 's' } as const
  const wall: Selection = { kind: 'wall', id: 'w' }

  // What stands beside a wall differs from what stands free: a handrail that sets itself, and where a rail or a body ends.
  const cases: [string, () => HouseDoc, Selection[], Placement][] = [
    ...([undefined, 'classic', 'steelWood', 'glass', 'plaster'] as const).flatMap((style): [string, () => HouseDoc, Selection[], Placement][] => [
      [`${style ?? 'Plain'} stair, away from a wall`, () => ({ ...lone(), stairs: { s: flight(0.6, style) } }), [own], slid(4)],
      [`${style ?? 'Plain'} stair, to a wall`, () => ({ ...lone(), stairs: { s: flight(4.6, style) } }), [own], slid(-4)],
      [`${style ?? 'Plain'} stair, to a doorway`, () => ({ ...doorway(-2.58), stairs: { s: flight(4, style) } }), [own], slid(-4)],
      [`${style ?? 'Plain'} stair, with its wall`, () => ({ ...lone(), stairs: { s: flight(0.6, style) } }), [own, wall], slid(4)],
    ]),
    ['stair beside the copy of a wall that comes along', () => ({ ...lone(true), stairs: { s: flight(6.6) } }), [own, { kind: 'repeat', id: 'p' }], slid(-5)],
    ...([{ kind: 'solid' }, { style: 'classic' }, { kind: 'solid', style: 'plaster' }] as Partial<Railing>[]).flatMap((more): [string, () => HouseDoc, Selection[], Placement][] => {
      const across = (z: number) => () => {
        const doc = docWith({})
        addWall(doc, 'x', 'ground', at(-3, -4), at(-3, 2))
        doc.railings.r = fence(z, more)
        return doc
      }
      const name = JSON.stringify(more)
      return [
        [`railing ${name}, away from a wall`, across(0), [{ kind: 'railing', id: 'r' }], slid(5)],
        [`railing ${name}, to a wall`, across(5), [{ kind: 'railing', id: 'r' }], slid(-5)],
        [`railing ${name}, to a doorway`, () => ({ ...doorway(-3.05), railings: { r: fence(5, more) } }), [{ kind: 'railing', id: 'r' }], slid(-5)],
      ]
    }),
  ]
  it.each(cases)('is drawn as the click puts it down: %s', async (_, make, picked, placement) => {
    for (const replaces of [true, false]) {
      useHouse.getState().load(make())
      const { landing, ghost } = held(extractGroup(useHouse.getState().doc, picked, { copy: !replaces }).clip, placement, replaces)
      rig = await mountScene(ghost)
      const drawn = drawnBy(rig)
      await rig.unmount()
      const landed = new Set(landing.selected.map((one) => ('id' in one ? one.id : '')))
      const alone = <T,>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([id]) => landed.has(id)))
      useHouse.getState().load(landing.doc)
      rig = await mountScene(
        <>
          <StairMeshes />
          <RailingMeshes />
        </>,
      )
      const all = drawnBy(rig)
      await rig.unmount()
      expect(drawn.length).toBeGreaterThan(0)
      // A paste leaves what it was copied from: only what landed counts.
      if (Object.keys(alone(landing.doc.stairs)).length + Object.keys(alone(landing.doc.railings)).length === Object.keys(landing.doc.stairs).length + Object.keys(landing.doc.railings).length) expect(drawn).toEqual(all)
      else for (const one of drawn) expect(all).toContain(one)
    }
  })

  it('turns red and back without building anything anew', async () => {
    const clip = clipOf(styledStair(stair, 'classic'), { kind: 'railing', id: 'r' })
    const placement = slid(6)
    const at0 = (invalid: boolean) => <GroupGhost clip={clip} placement={placement} invalid={invalid} />
    rig = await mountScene(at0(false))
    const before = parts(rig).map((mesh) => mesh.geometry.uuid)
    const lined = useGhostMeshes.getState().meshes.length
    await rig.render(at0(true))
    expect(parts(rig).map((mesh) => mesh.geometry.uuid)).toEqual(before)
    expect(useGhostMeshes.getState().meshes).toEqual([])
    await rig.render(at0(false))
    expect(parts(rig).map((mesh) => mesh.geometry.uuid)).toEqual(before)
    expect(useGhostMeshes.getState().meshes).toHaveLength(lined)
  })

  it('shows what is upstairs from the ground too, and nothing that is hidden', async () => {
    const count = async (more: { hidden?: true }, repeated = false) => {
      const doc = house()
      doc.stairs.s = { ...stair, ...more }
      doc.railings.r = { ...railing, levelId: 'l1', ...more }
      if (repeated) doc.repeats.p = { id: 'p', members: [own, { kind: 'railing', id: 'r' }], along: { x: 0, y: 0, z: 9 }, count: 1, hidden: true }
      useHouse.getState().load(doc)
      useUI.setState({ activeLevelId: 'ground' })
      const { clip } = extractGroup(useHouse.getState().doc, [own, { kind: 'railing', id: 'r' }])
      rig = await mountScene(held(clip, { centre: at(0, 0), offset: at(0, 8) }, true).ghost)
      const highest = parts(rig).length ? boxOf(rig).max.y : 0
      await rig.unmount()
      return highest
    }
    expect(await count({})).toBeCloseTo(3.2 + 1, 1)
    expect(await count({ hidden: true })).toBe(0)
    // Or through the repeat it is in.
    expect(await count({}, true)).toBe(0)
  })
})

describe('the group ghost of free shapes (SPEC v57 rule 8)', () => {
  it('draws one that adds in its finish and one that cuts as the dark of its hole, each where it lands, and says nothing of having no wall', async () => {
    const said = vi.spyOn(console, 'error')
    const doc = docWith({})
    const finish = { ...DEFAULT_FINISH.wall(), color: '#8a5a3c' as const }
    doc.shapes.adds = { ...newShape('adds', 'ground', 'box', 'solid', { x: 0, z: 0 }), finish }
    doc.shapes.cuts = newShape('cuts', 'ground', 'cylinder', 'cut', { x: 3, z: 0 })
    useHouse.getState().load(doc)
    const { clip } = extractGroup(useHouse.getState().doc, [{ kind: 'shape', id: 'adds' }, { kind: 'shape', id: 'cuts' }])
    rig = await mountScene(<GroupGhost clip={clip} placement={{ centre: { x: 0, z: 0 }, offset: { x: 0, z: 6 } }} invalid={false} itself />)
    const drawnIn = (material: unknown) => rig.find(isMesh).filter((mesh) => mesh.material === material).map((mesh) => new Box3().setFromObject(mesh))
    const [adds, cuts] = [drawnIn(heldShape(finish, false)), drawnIn(CUT_WAITS)]
    expect([adds.length, cuts.length]).toEqual([1, 1])
    expect([adds[0].min.x, adds[0].max.x, adds[0].min.z, adds[0].max.z].map((v) => Number(v.toFixed(3)))).toEqual([-0.5, 0.5, 5.5, 6.5])
    expect(cuts[0].min.x).toBeCloseTo(2.5, 2)
    expect(said).not.toHaveBeenCalled()
    said.mockRestore()
  })
})
