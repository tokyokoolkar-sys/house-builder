// v57: whatever a picture of the row leaves in the house, and what it has in the hand, is drawn with shaders that were made ahead.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Mesh, RepeatWrapping, type LineSegments, type Object3D, type Texture } from 'three'
import { act, Suspense, type FC, type ReactNode } from 'react'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import type { FloorFinishKind, FurnitureKind, HouseDoc, StairStyle, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { meshSort, setAheadCompiler, standInsFor } from '../../scene/gi/shapesAhead'
import { MarksAhead } from '../../scene/MarksAhead'
import { ColumnMeshes } from '../columns/ColumnMeshes'
import { StoredFloors } from '../floors/FloorMeshes'
import { HeldFloor } from '../floors/HeldFloor'
import { FurnitureGhost } from '../furniture/FurnitureGhost'
import { useFurnitureGhost } from '../furniture/furnitureGhostStore'
import { FURNITURE_KIND_IDS, newFurniture } from '../furniture/furnitureKinds'
import { FurnitureMeshes } from '../furniture/FurnitureMeshes'
import { OpeningMeshes } from '../openings/OpeningMeshes'
import { newRailing } from '../railings/railingEdit'
import { RAILING_LOOKS } from '../railings/railingLook'
import { useRailingSettings } from '../railings/railingSettings'
import { RailingGhost, RailingMeshes } from '../railings/RailingMeshes'
import { newDormer } from '../roofs/dormerEdit'
import { newRoof } from '../roofs/room'
import { RoofMeshes } from '../roofs/RoofMeshes'
import { toolChoices } from '../roofs/toolChoices'
import { StairMeshes } from '../stairs/StairMeshes'
import { StairParts } from '../stairs/StairParts'
import { shapedFor } from '../stairs/stairEdit'
import { FIRST_STAIR, newStair } from '../stairs/stairSettings'
import { mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { useBar } from './barStore'
import { HandsAhead } from './HandsAhead'
import { nextStep, PARTS, TOGETHER } from './handsParts'
import { KINDS, partRecord } from './kinds'
import type { PartId } from './kinds/row'
import { pickNew } from './looks'
import { DOOR_SPECS, FLOOR_FINISH_PICTURES, ROOF_PICTURES, WINDOW_SPECS } from './partPictures'
import { STAIR_PICTURES } from './pictures'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
// Without a page a pattern is an empty texture, which is not set to repeat as a drawn one is.
const { tiled } = vi.hoisted(() => ({ tiled: <A extends unknown[]>(draw: (...of: A) => Texture | null) => (...of: A) => {
  const texture = draw(...of)
  if (texture) texture.wrapS = texture.wrapT = 1000 satisfies typeof RepeatWrapping
  return texture
} }))
vi.mock('../finishes/textures', async (real) => { const module = await real<typeof import('../finishes/textures')>(); return { ...module, finishTexture: tiled(module.finishTexture) } })
vi.mock('../finishes/normalMaps', async (real) => { const module = await real<typeof import('../finishes/normalMaps')>(); return { ...module, finishNormalMap: tiled(module.finishNormalMap) } })

const square = (x: number, z: number, side = 4): Vec2[] => [{ x, z }, { x: x + side, z }, { x: x + side, z: z + side }, { x, z: z + side }]

/** One of all that the strips can place, each on ground of its own. */
function everything(): HouseDoc {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  const chalk = DEFAULT_FINISH.wall()
  const brick = { kind: 'brick', color: '#aa5544' } as const
  const specs = [...Object.values(DOOR_SPECS), ...Object.values(WINDOW_SPECS)]
  doc.walls.long = { id: 'long', levelId, a: { x: 0, z: 0 }, b: { x: 60, z: 0 }, bulge: 0, finish: { left: chalk, right: brick } }
  specs.forEach((spec, i) => (doc.openings[`o${i}`] = { ...structuredClone(spec), id: `o${i}`, wallId: 'long', offset: 3 + i * 5, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() }))
  FLOOR_FINISH_PICTURES.forEach(({ look }, i) => (doc.floors[look] = { id: look, levelId, height: 0, nodes: square(i * 5, 5), bulges: [0, 0, 0, 0], finish: DEFAULT_FINISH.floor(look as FloorFinishKind), sideFinish: chalk }))
  RAILING_LOOKS.forEach((look, i) => (doc.railings[look] = newRailing(look, { levelId, base: 0 }, [{ x: i * 5, z: 12 }, { x: i * 5 + 3, z: 12 }], { look, height: 1 })!))
  STAIR_PICTURES.forEach(({ look }, i) => {
    const style = look === 'plain' || look === 'spiral' ? undefined : (look as StairStyle)
    doc.stairs[look] = newStair(doc, { id: look, levelId, at: { x: i * 6, z: 20 }, dir: 0, width: 1 }, { ...shapedFor(FIRST_STAIR, look, 2.7), style })
  })
  ROOF_PICTURES.forEach(({ look: style }, i) => {
    const roof = newRoof(style, { nodes: square(i * 6, 30), bulges: [0, 0, 0, 0] }, { ...toolChoices(), levelId, style })
    doc.roofs[style] = style === 'gable' ? { ...roof, dormers: [newDormer(doc, roof, { x: 2, z: 31 }, 'dormer')] } : roof
  })
  FURNITURE_KIND_IDS.forEach((kind, i) => (doc.furniture[kind] = newFurniture(kind, { x: i * 3, z: 40 }, levelId, 0, kind)))
  for (const section of ['square', 'round'] as const) doc.columns[section] = { id: section, levelId, at: { x: section === 'round' ? 2 : 0, z: 50 }, section, width: 0.3, height: 2.7, finish: DEFAULT_FINISH.steel() }
  return doc
}

/** The sorts of all that is seen under it, and one thing's name for each. */
function sortsOf(root: Object3D): Map<string, string> {
  const found = new Map<string, string>()
  root.traverse((object) => {
    if (!(object instanceof Mesh || 'isLineSegments' in object)) return
    const mesh = object as Mesh | LineSegments
    for (const material of [mesh.material].flat()) if (material.visible) found.set(meshSort(mesh as Mesh, material), `${mesh.parent?.name || mesh.parent?.parent?.userData.pick?.selection?.id || '?'} ${material.type}`)
  })
  return found
}

let rig: Rig | null = null
const shown = async (what: ReactNode) => {
  await rig?.unmount()
  rig = await mountScene(
    <Suspense>
      <group name="shown">{what}</group>
    </Suspense>,
  )
  const there = () => rig!.find((o): o is Object3D => o.name === 'shown')[0]
  // What a Screen wears is drawn first.
  for (let i = 0; i < 200 && !there(); i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  return there()
}

beforeEach(async () => {
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: 'ground' })
  await act(async () => useHouse.getState().load(everything()))
})
afterEach(async () => {
  await rig?.unmount()
  rig = null
})

const pointer = { current: { x: 0, z: 0 } }
const LAYERS: [string, () => ReactNode][] = [
  ['the walls', () => <WallMeshes />],
  ['the doors and windows', () => <OpeningMeshes />],
  ['the floors', () => <StoredFloors />],
  ['the railings', () => <RailingMeshes />],
  ['the stairs', () => <StairMeshes />],
  ['the roofs', () => <RoofMeshes />],
  ['the furniture', () => <FurnitureMeshes />],
  ['the columns', () => <ColumnMeshes />],
  ['a railing in the hand', () => Object.values(useHouse.getState().doc.railings).map((railing) => <RailingGhost key={railing.id} railing={railing} />)],
  ['a stair in the hand', () => Object.values(useHouse.getState().doc.stairs).flatMap((stair) => (['ghost', 'invalid'] as const).map((look) => <StairParts key={stair.id + look} stair={stair} height={2.7} base={0} look={look} />))],
  ['a floor in the hand', () => FLOOR_FINISH_PICTURES.flatMap(({ look }) => [false, true].map((invalid) => <HeldFloor key={look + invalid} outline={square(0, 0)} finish={DEFAULT_FINISH.floor(look as FloorFinishKind)} sideFinish={DEFAULT_FINISH.wall()} height={0.4} invalid={invalid} />))],
]

for (const look of ['new', 'classic'] as const)
  it(`in ${look}: what stands in the house and what is in the hand has its shaders made ahead`, async () => {
    useLookStore.setState({ look })
    const made = new Set<string>()
    for (const Piece of PARTS) for (const one of standInsFor(await shown(<Piece />))) made.add(one.userData.shapeKey as string)
    const missing: string[] = []
    const check = (name: string, root: Object3D) => {
      const sorts = sortsOf(root)
      expect(sorts.size, name).toBeGreaterThan(0)
      for (const [sort, of] of sorts) if (!made.has(sort)) missing.push(`${name}: ${of} ${sort}`)
    }
    for (const [name, Layer] of LAYERS) check(name, await shown(<Layer />))
    for (const kind of ['tree', 'sofa', 'ceiling-light'] as FurnitureKind[]) {
      useFurnitureGhost.setState({ ghost: newFurniture(kind, { x: 0, z: 0 }, 'ground', 0, 'ghost') })
      check(`a ${kind} in the hand`, await shown(<FurnitureGhost pointer={pointer} />))
    }
    expect(missing).toEqual([])
  }, 30_000)

it('every part of the row that has pictures makes its own ahead, or has a finish alone', () => {
  const plain = ['wall', 'floor', 'column', 'saved']
  const parts = KINDS.flatMap(({ parts = [] }) => parts).filter(({ strip }) => strip)
  expect(parts.filter(({ ahead }) => !ahead).map(({ id }) => id).sort()).toEqual([...plain].sort())
})

/** The whole line, with this in the hand all the time. */
function line(part: PartId | null, framed: string | null): { name: string; held: boolean; first: boolean }[] {
  const steps: ReturnType<typeof line> = []
  const done = new Set<string>()
  for (let next = nextStep(done, part, framed); next; next = nextStep(done, part, framed)) {
    steps.push(next)
    done.add(next.name)
  }
  return steps
}
const nameOf = (Piece: FC) => String(PARTS.indexOf(Piece))
const ALL = PARTS.map(nameOf)
const MARKS = nameOf(MarksAhead)

it('what the part in the hand has goes first, all of the framed picture of it before the others, and nothing is left out', () => {
  expect(line(null, null)).toMatchObject(ALL.map((name) => ({ name, held: false, first: false })))
  for (const [part, framed] of [['railing', 'glass'], ['stair', 'steelWood'], ['roof', 'gable'], ['roof', 'cone'], ['wall', 'wall'], ['room', null], ['measure', null]] as const) {
    const own = (partRecord(part)?.ahead ?? []).map(nameOf)
    // A part that shows only marks has none of its own.
    const picture = part === 'measure' ? [] : [`${part}:${framed}`]
    expect(line(part, framed), part).toMatchObject([
      ...[...picture, MARKS].map((name) => ({ name, held: true, first: true })),
      ...own.map((name) => ({ name, held: true, first: false })),
      ...ALL.filter((name) => name !== MARKS && !own.includes(name)).map((name) => ({ name, held: false, first: false })),
    ])
  }
})

it('every picture has a first turn of its own, and none has it twice; the marks have theirs after the first of them', () => {
  const [glass, bars] = ['glass', 'plain-bars'].map((look) => nextStep(new Set(), 'railing', look)!.name)
  expect(nextStep(new Set([glass]), 'railing', 'plain-bars')).toMatchObject({ name: bars, first: true })
  expect(nextStep(new Set([glass, bars]), 'railing', 'glass')).toMatchObject({ name: MARKS, first: true })
  expect(nextStep(new Set([glass, bars, MARKS]), 'railing', 'glass')).toMatchObject({ first: false })
  expect(nextStep(new Set([glass, ...ALL]), 'railing', 'glass')).toBeNull()
})

const firstOf = (part: PartId, look: string) => nextStep(new Set(), part, look)!.drawn

/** Pictures one after the other, 5 ms each. */
function clock() {
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (call: FrameRequestCallback) => frames.push(call))
  let now = 10_000
  const pictures = async (count: number) => {
    for (let i = 0; i < count; i++) {
      now += 5
      await act(async () => {
        frames.splice(0).forEach((call) => call(now))
        await new Promise((resolve) => setTimeout(resolve))
      })
    }
  }
  return { pictures, from: (at: number) => void (now = at) }
}
const sortsShown = async (what: ReactNode) => standInsFor(await shown(what)).map((one) => one.userData.shapeKey as string)
const sortsIn = (group: Object3D) => group.children.map((one) => one.userData.shapeKey as string)

it('a part taken while others are made goes first and does not wait for a still hand, and nothing is made twice', async () => {
  const { pictures, from } = clock()
  const made: string[] = []
  setAheadCompiler({ compileShapes: async (group) => void made.push(...sortsIn(group)) })
  try {
    const glass = standInsFor(await shown(firstOf('railing', 'glass'))).map((one) => one.userData.shapeKey as string)
    await rig?.unmount()
    rig = await mountScene(<HandsAhead />)
    for (let i = 0; i < 70; i++) await rig.frame()
    for (let i = 0; i < 40 && made.length === 0; i++) await pictures(1)
    expect(made.length).toBeGreaterThan(0)
    // The hand, which moved last at 0, has not been still for long: the line waits.
    from(0)
    await pictures(5)
    const waiting = made.length
    await pictures(20)
    expect(made.length).toBe(waiting)
    from(0)
    useRailingSettings.setState({ look: 'glass' })
    await act(async () => useBar.setState({ part: 'railing' }))
    const wanted = glass.filter((sort) => !made.includes(sort))
    expect(wanted.length).toBeGreaterThan(0)
    await pictures(40)
    expect(new Set(made.slice(waiting, waiting + wanted.length))).toEqual(new Set(wanted))
    expect(new Set(made).size).toBe(made.length)
  } finally {
    setAheadCompiler(null)
    useBar.setState({ part: null })
    vi.unstubAllGlobals()
  }
}, 30_000)

describe('the framed picture goes before Bounced light (SPEC v57 rule 56)', () => {
  /** The page once it draws, with a maker of shaders that waits for the test, and the railing or a stair in the hand. */
  async function taken(look: 'glass' | 'plain-bars', part: 'railing' | 'stair' = 'railing', house: ReactNode = null) {
    const { pictures } = clock()
    const asked: { sorts: string[]; inHand: boolean; end: (made: boolean) => void; fail: () => void }[] = []
    let holds = 0
    setAheadCompiler({
      compileShapes: (group, inHand = false) => new Promise((resolve, reject) => void asked.push({ sorts: sortsIn(group), inHand, end: resolve, fail: () => reject(new Error('no')) })),
      holdForHand: () => (holds++, () => void holds--),
    })
    if (part === 'railing') useRailingSettings.setState({ look })
    else pickNew(part, look)
    useBar.setState({ part })
    rig = await mountScene(
      <>
        {house}
        <HandsAhead />
      </>,
    )
    for (let i = 0; i < 70; i++) await rig.frame()
    await pictures(10)
    return { pictures, asked, holds: () => holds }
  }
  afterEach(async () => {
    await rig?.unmount()
    rig = null
    setAheadCompiler(null)
    useBar.setState({ part: null })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('the light waits over all its sorts, a few at a time, and no longer', async () => {
    const { pictures, asked, holds } = await taken('glass')
    let count = 0
    const sorts: string[] = []
    for (; asked[count]?.inHand; count++) {
      sorts.push(...asked[count].sorts)
      expect(asked[count].sorts.length).toBeLessThanOrEqual(TOGETHER)
      expect(holds()).toBe(1)
      asked[count].end(true)
      await pictures(10)
    }
    expect(holds()).toBe(0)
    // The next in line goes on, for the light to be on.
    expect(asked).toHaveLength(count + 1)
    await rig?.unmount()
    // Its own, and after them those of the marks that every tool draws.
    const [own, marks] = [await sortsShown(firstOf('railing', 'glass')), await sortsShown(<MarksAhead />)]
    expect(sorts.slice(0, own.length).sort()).toEqual(own.sort())
    expect(sorts.slice(own.length).sort()).toEqual(marks.filter((sort) => !own.includes(sort)).sort())
    // What is not in the first compile is begun only when that is done: a click at once would be there before it.
    expect(asked[0].sorts).toHaveLength(own.length)
  })

  /** A picture with more than go in one compile, for as long as `during` runs. */
  async function crowded(during: () => Promise<void>) {
    const record = partRecord('stair')!
    const { First } = record
    if (!First) throw new Error('a stair has none')
    record.First = ({ look }) => (
      <>
        <First look={look} />
        <MarksAhead />
      </>
    )
    try {
      await during()
    } finally {
      record.First = First
    }
  }

  it('one that cannot be drawn is said and left out: the house stays, the light waits no more and the next in line goes on', async () => {
    const [warned] = [vi.spyOn(console, 'warn').mockImplementation(() => {}), vi.spyOn(console, 'error').mockImplementation(() => {})]
    const record = partRecord('railing')!
    const { First } = record
    record.First = () => {
      throw new Error('no such thing')
    }
    try {
      const { pictures, asked, holds } = await taken('glass', 'railing', <group name="house" />)
      expect(warned).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'no such thing' }))
      expect(rig!.find((o): o is Object3D => o.name === 'house')).toHaveLength(1)
      // It counts as made: what is asked for now are the marks.
      const first = asked[0]
      for (let i = 0; i < asked.length && asked[i].inHand; i++) {
        asked[i].end(true)
        await pictures(10)
      }
      expect(holds()).toBe(0)
      expect(asked.at(-1)!.inHand).toBe(false)
      const marks = await sortsShown(<MarksAhead />)
      expect(first.sorts.every((sort) => marks.includes(sort))).toBe(true)
    } finally {
      record.First = First
    }
  })

  it('no compile has more than go together, and once the part is put away no more are asked for', () => crowded(async () => {
    const all = standInsFor(await shown(firstOf('stair', 'glass'))).length
    await rig?.unmount()
    expect(all).toBeGreaterThan(TOGETHER)
    expect(all).toBeLessThanOrEqual(3 * TOGETHER)
    const { pictures, asked } = await taken('glass', 'stair')
    asked[0].end(true)
    await pictures(10)
    expect(asked.map(({ sorts }) => sorts.length)).toEqual([TOGETHER, Math.min(TOGETHER, all - TOGETHER)])
    await act(async () => useBar.setState({ part: null }))
    asked[1].end(true)
    await pictures(10)
    expect(asked.filter(({ inHand }) => inHand)).toHaveLength(2)
  }))

  it('a few that fail do not keep the rest from being made; they are asked for once more after them, and then no more', () => crowded(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pictures, asked, holds } = await taken('glass', 'stair')
    let count = 0
    for (; asked[count]?.inHand; count++) {
      if (asked[count].sorts[0] === asked[0].sorts[0]) asked[count].fail()
      else asked[count].end(true)
      await pictures(10)
    }
    const groups = asked.slice(0, count).map(({ sorts }) => sorts)
    const again = groups.findIndex(([sort], i) => i > 0 && sort === groups[0][0])
    expect(again).toBeGreaterThan(1)
    expect(groups[again]).toEqual(groups[0])
    // One of the marks that failed with it is asked for again in their own turn.
    const once = groups.slice(0, again).flat()
    expect(new Set(once).size).toBe(once.length)
    expect(holds()).toBe(0)
  }))

  it('begins as soon as the house is drawn for a part that is in the hand by then, and for nothing else', async () => {
    const early = async (part: PartId | null) => {
      const asked: string[] = []
      const { pictures } = clock()
      setAheadCompiler({ compileShapes: async (group) => void asked.push(...sortsIn(group)) })
      useBar.setState({ part })
      rig = await mountScene(<HandsAhead />)
      for (let i = 0; i < 30; i++) await rig.frame()
      await pictures(10)
      await rig.unmount()
      rig = null
      return asked.length > 0
    }
    expect([await early('railing'), await early(null)]).toEqual([true, false])
  })

  it('a part put away while its shaders are made: the light waits no more, and the rest of it is not asked for', async () => {
    const { pictures, asked, holds } = await taken('glass')
    expect([asked.length, holds()]).toEqual([1, 1])
    await act(async () => useBar.setState({ part: null }))
    await pictures(10)
    expect(holds()).toBe(0)
    asked[0].end(true)
    await pictures(10)
    expect(asked.slice(1).every(({ inHand }) => !inHand)).toBe(true)
  })

  it('another picture picked meanwhile waits for no more than those that are being made', async () => {
    const { pictures, asked, holds } = await taken('plain-bars')
    useRailingSettings.setState({ look: 'glass' })
    await pictures(10)
    asked[0].end(true)
    await pictures(10)
    const next = asked.at(-1)!
    expect([next.inHand, holds()]).toEqual([true, 1])
    await rig?.unmount()
    const glass = standInsFor(await shown(firstOf('railing', 'glass'))).map((one) => one.userData.shapeKey as string)
    expect(next.sorts.every((sort) => glass.includes(sort))).toBe(true)
  })

  it.each(['is told no', 'fails'])('what was not made, as the maker %s, is asked for again by the next that needs it', async (how) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { pictures, asked } = await taken('glass')
    const again = () => asked.slice(1).some(({ sorts }) => sorts.some((sort) => asked[0].sorts.includes(sort)))
    for (let i = 0; i < 200 && asked[i] && !again(); i++) {
      if (how === 'fails') asked[i].fail()
      else asked[i].end(false)
      await pictures(8)
    }
    expect(again()).toBe(true)
  }, 30_000)
})
