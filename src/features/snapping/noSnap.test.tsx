// v56 (SPEC v56 rules 11, 12 and 14): with Alt held nothing snaps, whichever tool or drag it is. The list below names every one of
// them; a new one that is not in it fails, until somebody has said there what Alt does in it.
import { act, type ReactNode } from 'react'
import { Vector3, Ray } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { holdAlt } from '../../core/noSnap'
import { shapeStep } from '../../core/snap'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Opening, Railing, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { dragArrow } from '../../scene/arrowTestKit'
import { createGestures, useGroupDrag } from '../../scene/group/gestures'
import { groundSubscribers } from '../../scene/groundPointer'
import { addWallPoint } from '../../scene/placing/addPoint'
import { snapColumnPoint } from '../columns/columnRules'
import { FloorTool } from '../floors/FloorTool'
import { landNode } from '../floors/shape'
import { snapWithTurn } from '../furniture/furniturePlace'
import { snapAlongRun, runOf } from '../openings/alongRun'
import { cornerSnapped, sizedAlong } from '../openings/cornerSnap'
import { snapOffset } from '../openings/placement'
import { moveWhole } from '../railings/railingDrag'
import { railingSnap } from '../railings/railingSnap'
import { edgeBulgeUnder, shapeBendStep } from '../roofs/handles'
import { snapInHouse } from '../roofs/draft'
import { RoofTool } from '../roofs/RoofTool'
import { useRoofDraft } from '../roofs/roofDraft'
import { moveShapeTo, useShapeDrag } from '../shapes/shapeDrag'
import { knifeClick, knifePoint, resetKnife, useKnife } from '../shapes/knife/knifeStore'
import { useShapeTool } from '../shapes/shapeToolStore'
import { wallPresetShape, wallSnapBox } from '../shapes/wallSnap'
import { shortenToLot } from '../sizes/typedSize'
import { fitAt, snapStairFoot } from '../stairs/stairRules'
import { VoidTool } from '../voids/VoidTool'
import { bulgeUnder } from '../walls/bend'
import { DrawTool } from '../walls/DrawTool'
import { landOn } from '../walls/landing'
import { addOpening, docWith } from '../walls/testDocs'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { useWallSettings } from '../walls/wallSettings'
import { useSnapMark } from './markStore'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

const code = Object.fromEntries(Object.entries(import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })).map(([path, text]) => [path.slice(1), text as string]))

/** What takes the pointer to place or drag something, and what Alt does there. */
const TOOLS: Record<string, string> = {
  'src/features/walls/DrawTool.tsx': 'the points of a wall, a room and a Curve: the centimetre, no 45° line, no end or wall taking hold',
  'src/features/walls/JunctionHandles.tsx': 'a corner of walls: snapPlanPoint',
  'src/features/walls/BendHandle.tsx': 'the bend of a wall: bulgeUnder to the centimetre, no smooth bend taking hold',
  'src/features/walls/WallArrows.tsx': 'sizes: the fine step',
  'src/features/floors/FloorTool.tsx': 'the points of a floor: snapPlanPoint, closed within 8 px',
  'src/features/floors/useNodeDrag.ts': 'a point of a floor: snapPlanPoint',
  'src/features/floors/useEdgeBend.ts': 'the bend of an edge of a floor or an opening in one: edgeBulgeUnder',
  'src/features/floors/FloorArrows.tsx': 'sizes: the fine step',
  'src/features/floors/PullArrows.tsx': 'sizes: the fine step',
  'src/features/floors/RoomFloorTool.tsx': 'a click names a room; nothing is put at the pointer',
  'src/features/voids/VoidTool.tsx': 'the points of an opening in a floor, a circle too: snapPlanPoint, closed within 8 px',
  'src/features/voids/useVoidDrag.ts': 'a point of an opening in a floor: snapPlanPoint',
  'src/features/roofs/RoofTool.tsx': 'the points of a roof: snapInHouse, closed within 8 px; in Room mode a click names a room',
  'src/features/roofs/RoofHandles.tsx': 'a point of a roof: snapInHouse; the bend of its edge: edgeBulgeUnder; sizes: the fine step',
  'src/features/roofs/RoofHandle.tsx': 'the handle RoofHandles gives its drags to',
  'src/features/railings/RailingTool.tsx': 'the points of a railing: railingSnap, and no edge lights up',
  'src/features/railings/RailingHandles.tsx': 'a point of a railing, the whole of it, its height',
  'src/features/columns/ColumnTool.tsx': 'snapColumnPoint',
  'src/features/columns/columnDrag.ts': 'snapColumnPoint',
  'src/features/columns/ColumnArrows.tsx': 'sizes: the fine step',
  'src/features/shapes/ShapeTool.tsx': 'snapPlanPoint; in a wall and with the knife shapeStep',
  'src/features/shapes/knife/KnifeTool.tsx': 'the push of a cut: the fine step',
  'src/features/shapes/shapeDrag.ts': 'snapPlanPoint',
  'src/features/shapes/WallShapeHandles.tsx': 'along and up a wall: shapeStep',
  'src/features/shapes/ShapeArrows.tsx': 'sizes: the fine step',
  'src/features/shapes/PushArrow.tsx': 'sizes: the fine step',
  'src/features/shapes/ShapeRings.tsx': 'turns: the fine step',
  'src/features/stairs/StairTool.tsx': 'the foot: snapStairFoot, no fit between walls',
  'src/features/stairs/stairDrag.ts': 'the foot: snapStairFoot, no fit between walls',
  'src/features/stairs/StairArrows.tsx': 'sizes: the fine step; its bends go by whole steps of the stair, which are its own',
  'src/features/furniture/FurnitureTool.tsx': 'snapWithTurn',
  'src/features/furniture/furnitureDrag.ts': 'snapWithTurn',
  'src/features/furniture/FurnitureArrows.tsx': 'sizes: the fine step',
  'src/features/openings/PlaceController.tsx': 'snapOffset, and no corner takes hold',
  'src/features/openings/OpeningMeshes.tsx': 'snapAlongRun, and no corner takes hold',
  'src/features/openings/ResizeHandles.tsx': 'a side: sizedAlong, and no corner takes hold',
  'src/features/openings/OpeningArrows.tsx': 'sizes: the fine step',
  'src/features/site/LotArrows.tsx': 'the lot goes by half metres, typed in too: it has no finer step',
  'src/features/site/StreetTool.tsx': 'a click names a side of the lot; nothing is put at the pointer',
  'src/features/measure/MeasureTool.tsx': 'the points measured: landOn',
  'src/features/repeat/RepeatLayer.tsx': 'how many: a number of copies has no finer step',
  'src/features/refimage/RefImageLayer.tsx': 'two points of a picture: they never snapped',
  'src/features/facade/card/facePlacing.tsx': 'a place on a face: by the centimetre as it is, and nothing catches',
  'src/features/facade/editor/OutlineDraw.tsx': 'the cell editor, a drawing of its own with its own grid',
  'src/scene/ArrowHandle.tsx': 'every arrow: fineHeld',
  'src/scene/PlanHandle.tsx': 'the handle StairArrows gives a bend and a swing to',
  'src/scene/LevelArrows.tsx': 'sizes: the fine step',
  'src/scene/GroupLayer.tsx': 'the gestures of a selection',
  'src/scene/group/gestures.ts': 'a selection moved or turned: fineHeld',
  'src/scene/PlacingLayer.tsx': 'a copy to place: fineHeld',
}
/** What only carries the pointer to those. */
const CARRIERS = ['src/scene/groundPointer.ts', 'src/scene/GroundCatcher.tsx', 'src/scene/handleSession.ts', 'src/features/walls/wallPointer.ts', 'src/scene/camera/WalkRig.tsx', 'src/hud/SelectLayer.tsx']
const TAKES = /useGroundPointer\(|useWallPointer\(|setPointerCapture(\?\.)?\(|<ArrowHandle|<PlanHandle|<PushArrow|useHandleSession|createGestures\(|groupOffset\(/
const isTest = (path: string) => /\.test\.|[tT]est(Rig|Kit)|[hH]arness/.test(path)

describe('the list of tools and drags', () => {
  it('names every one there is, and none that is gone', () => {
    const found = Object.keys(code).filter((path) => !isTest(path) && TAKES.test(code[path]) && !CARRIERS.includes(path) && !/placing\/offset/.test(path))
    expect(found.sort()).toEqual(Object.keys(TOOLS).sort())
  })

  it('none of them reads the grid, a catch or the fine step but where Alt is asked', () => {
    const holders: [RegExp, string[]][] = [
      // The grid's sizes as set: the steps, the drawn grid and its rows in Display.
      [/gridSizes\b/, ['src/core/snap.ts', 'src/core/ui.ts', 'src/scene/Grid.tsx', 'src/hud/DisplayPanel.tsx']],
      [/OPENING_SNAP_STEP\b/, ['src/core/constants.ts', 'src/features/openings/placement.ts']],
      [/CORNER_SNAP\b/, ['src/core/constants.ts', 'src/features/openings/cornerSnap.ts']],
      [/FURNITURE_SNAP\b/, ['src/core/constants.ts', 'src/features/furniture/furniturePlace.ts']],
      [/resolveSnap\(/, ['src/features/snapping/objectSnap.ts', 'src/features/snapping/snapPoint.ts']],
      [/snapPlacement\(/, ['src/features/furniture/furniturePlace.ts']],
      // Shift frees a wall from its 45° line; everywhere else it is the fine step, which Alt is too (fineHeld).
      [/shiftKey \?|fine(Step)?: event\.shiftKey|, (event|pointer)\.shiftKey(, |\))/, ['src/features/walls/DrawTool.tsx']],
    ]
    for (const [uses, where] of holders) {
      const found = Object.keys(code).filter((path) => !isTest(path) && uses.test(code[path].replace(/^\s*(\/\/|\/?\*).*$/gm, '')))
      expect(found.sort(), String(uses)).toEqual(where.sort())
    }
  })
})

// A room's corner with a door's wall: a (0,0)-(4,0), b (4,0)-(4,4), and beside it a bowed wall, a floor and a railing's line.
function house(): HouseDoc {
  const doc = addOpening(docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 4] }), 'w', 'a', 2, 'windowSmall')
  doc.levels.push({ id: 'up', height: doc.levels[0].height })
  doc.floors.f = { id: 'f', levelId: GROUND_LEVEL_ID, nodes: [{ x: -6, z: 2 }, { x: -2, z: 2 }, { x: -2, z: 6 }, { x: -6, z: 6 }], finish: { kind: 'oak', color: '#be9060' }, height: 0, sideFinish: { kind: 'wood', color: '#8c6643' } } as never
  return doc
}
const doc = () => useHouse.getState().doc
/** Near the end of the wall a at (0,0), off every step: a pointer that everything there would catch. */
const POINTER: Vec2 = { x: 0.1237, z: 0.0861 }
const CENTIMETRE: Vec2 = { x: 0.12, z: 0.09 }
const near = { y: 0, radius: 0.3 }

let rig: Rig | null = null
const page = new EventTarget()
const mounted = async (content: ReactNode) => (rig = await mountScene(content))
const alt = (on: boolean) => act(async () => holdAlt(on))

beforeEach(() => {
  vi.stubGlobal('window', page)
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', editing: false, activeLevelId: GROUND_LEVEL_ID, selection: null, selected: [], toasts: [], objectSnap: true, gridSizes: { wall: 1, shape: 0.5 }, viewing: null, cutaway: 'up', pointerWorld: new Vector3() })
  useWallSettings.setState({ look: 'wall' })
  resetKnife()
})
afterEach(async () => {
  holdAlt(false)
  await rig?.unmount()
  rig = null
  groundSubscribers.clear()
  useRoofDraft.getState().setNodes([])
  vi.unstubAllGlobals()
})

/** A place each tool or drag works out from the pointer, and what it makes of it. */
const POINTS: Record<string, () => Vec2> = {
  'a wall, a room, a measured point': () => landOn(POINTER, 0.3, 0, false).at,
  'a floor and an opening in one': () => landNode({ point: POINTER, levelId: GROUND_LEVEL_ID, ...near }),
  'a roof': () => snapInHouse(POINTER, doc(), GROUND_LEVEL_ID, near),
  'a railing': () => railingSnap(POINTER, GROUND_LEVEL_ID, near),
  'a column': () => snapColumnPoint(POINTER, doc(), GROUND_LEVEL_ID, 0.2, near),
  'the foot of a stair': () => snapStairFoot(doc(), POINTER),
  furniture: () => snapWithTurn(doc(), GROUND_LEVEL_ID, 'sofa-3', POINTER, 0, { turnDeg: 0 }, undefined, { width: 0.2, depth: 0.1 }).placed.at,
}

describe('a point (SPEC v56 rules 11 and 14)', () => {
  it.each(Object.entries(POINTS))('of %s goes where the pointer is, to the centimetre, and shows no mark', (_, land) => {
    expect(land()).not.toEqual(CENTIMETRE)
    holdAlt(true)
    expect(land()).toEqual(CENTIMETRE)
    expect(useSnapMark.getState().hit).toBeNull()
  })

  it('stays on the lot', () => {
    holdAlt(true)
    const far = landOn({ x: 1e3, z: 0.123 }, 0.3, 0, false).at
    expect(far.x).toBeLessThan(200)
    expect(far.z).toBe(0.12)
  })

  it('of a roof is not caught by a bowed wall either', () => {
    const bowed = structuredClone(doc())
    bowed.walls.a.bulge = 1
    const at = { x: 2.0137, z: -0.9 }
    expect(snapInHouse(at, bowed, GROUND_LEVEL_ID, { y: 0, radius: 0.001 })).not.toEqual({ x: 2.01, z: -0.9 })
    holdAlt(true)
    expect(snapInHouse(at, bowed, GROUND_LEVEL_ID, { y: 0, radius: 0.001 })).toEqual({ x: 2.01, z: -0.9 })
  })

  it('a stair is not fitted to the walls, and keeps its quarter turns', () => {
    const fit = () => fitAt(doc(), GROUND_LEVEL_ID, { x: 3.3, z: 3.5 }, 3, 0.9, 0.5)
    expect(fit()).not.toBeNull()
    holdAlt(true)
    expect(fit()).toBeNull()
  })

  it('a railing moved whole goes by whole centimetres', () => {
    const railing = { nodes: [{ x: 1, z: 1 }, { x: 2, z: 1 }] } as Railing
    holdAlt(true)
    expect(moveWhole(railing, 0.1237, -0.0861).nodes[0]).toEqual({ x: 1.12, z: 0.91 })
  })

  it('a point put in a wall is where it was asked, to the centimetre', () => {
    const joints = () => Object.values(doc().walls).flatMap((w) => [w.a.x, w.b.x])
    holdAlt(true)
    addWallPoint('a', { x: 0.837, z: 0.02 })
    expect(joints()).toContain(0.84)
  })

  // Every one of these came out a last digit off, as 0.8399999999999999.
  it('put on whole centimetres is on them to the last digit', () => {
    const house = structuredClone(doc())
    Object.assign(house.walls, docWith({ far: [-7.27, 3, -1.27, 3] }).walls)
    useHouse.getState().load(house)
    holdAlt(true)
    addWallPoint('far', { x: -4.9, z: 3 })
    const ends = Object.values(doc().walls).flatMap((w) => [w.a.x, w.b.x])
    expect(ends).toContain(-4.9)
    expect(moveWhole({ nodes: [{ x: -7.27, z: 0.1 }] } as Railing, 5, 0.2).nodes).toEqual([{ x: -2.27, z: 0.3 }])
    expect(shortenToLot(doc(), { x: -7.27, z: 0.07 }, { x: -2.27, z: 0.3 })).toEqual({ x: -2.27, z: 0.3 })
  })

  it('the other parts of a joined shape keep to whole centimetres however often they are moved', () => {
    const part = (id: string, x: number) => ({ id, levelId: GROUND_LEVEL_ID, kind: 'box', at: { x, z: -7.27 }, size: { x: 1, y: 1, z: 1 }, base: 0, rotation: { yaw: 0, pitch: 0, roll: 0 } }) as unknown as FreeShape
    const [held, other] = [part('one', -7), part('two', -7.27)]
    useShapeDrag.setState({ drag: { id: 'one', kind: 'move', shape: held, start: { x: 0, y: 0 }, grip: { y: 0, offset: { x: 0, z: 0 } }, doc: doc(), toasted: false, group: [held, other] } })
    holdAlt(true)
    const places = Array.from({ length: 60 }, (_, i) => {
      moveShapeTo({ x: -7 + ((i * 37) % 101) / 10, z: -7.27 + ((i * 53) % 89) / 10 })
      return useShapeDrag.getState().drag!.group![1].at
    })
    expect(places.filter(({ x, z }) => x !== Number(x.toFixed(2)) || z !== Number(z.toFixed(2)))).toEqual([])
    useShapeDrag.setState({ drag: null })
  })
})

describe('what the game says (SPEC v56 rule 16)', () => {
  it('tells of Alt wherever it tells what a point snaps to', () => {
    const texts = Object.keys(code).filter((path) => !isTest(path)).flatMap((path) => code[path].replace(/^\s*(\/\/|\/?\*).*$/gm, '').match(/(['"`>])[^'"`<>\n]*\bsnaps? to (the|wall)\b[^'"`<>\n]*/gi) ?? [])
    expect(texts.length).toBeGreaterThan(1)
    expect(texts.filter((text) => !text.includes('Alt'))).toEqual([])
  })
})

describe('along a wall (SPEC v56 rule 11)', () => {
  const window = () => doc().openings.w as Opening

  it('a door or window goes by the centimetre, and a corner does not take hold of it', () => {
    const run = runOf(doc(), window())
    expect([snapOffset(1.337, 4), snapAlongRun(run, 1.337)]).toEqual([1.25, 1.25])
    const beside = { ...window(), offset: 4 - window().width / 2 - 0.13 }
    expect(cornerSnapped(doc(), beside)).not.toBe(beside)
    holdAlt(true)
    expect([snapOffset(1.337, 4), snapAlongRun(run, 1.337)]).toEqual([1.34, 1.34])
    expect(cornerSnapped(doc(), beside)).toBe(beside)
    // The wall's ends are a limit.
    expect([snapOffset(-1, 4), snapOffset(9, 4)]).toEqual([0, 4])
  })

  it('nor of a side that is sized', () => {
    const end = () => {
      const { spec, offset } = sizedAlong(doc(), window(), 'end', 3.887)
      return offset + spec.width / 2
    }
    expect(end()).toBeCloseTo(4, 9)
    holdAlt(true)
    expect(end()).toBeCloseTo(3.89, 9)
  })

  it('a cut or a niche in a wall goes by the centimetre', () => {
    const hit = { wallId: 'a', along: 1.337, y: 1.263, side: 'left', point: { x: 1.337, z: 0 } } as Parameters<typeof wallSnapBox>[1]
    holdAlt(true)
    expect(wallSnapBox(doc(), hit, 's', shapeStep())).toMatchObject({ lift: 0.76, attach: { offset: 1.34 } })
    expect(wallPresetShape(doc(), hit, 's', 'niche')).toMatchObject({ attach: { offset: 1.34 } })
  })
})

describe('a bend (SPEC v56 rule 11)', () => {
  it('of a wall or an edge goes by the centimetre, and no wall on the edge takes hold of it', () => {
    const [a, b] = [{ x: 0, z: 0 }, { x: 4, z: 0 }]
    const wall = doc().walls.a
    const beside = { a, b, bulge: 0.4 }
    const bends = () => [bulgeUnder(wall, { x: 2, z: -0.337 }), edgeBulgeUnder(a, b, { x: 2, z: -0.337 }, []), edgeBulgeUnder(a, b, { x: 2, z: -0.337 }, [beside])]
    expect(bends()).toEqual([0.25, 0.25, 0.4])
    expect(shapeBendStep({ shiftKey: false })).toBe(0.05)
    holdAlt(true)
    expect(bends()).toEqual([0.34, 0.34, 0.34])
    expect(shapeBendStep({ shiftKey: false })).toBe(0.01)
  })
})

describe('furniture (SPEC v56 rule 11)', () => {
  it('let go by its wall keeps the turn it is shown with, and takes hold of the wall again when Alt is let go', () => {
    const place = (shown?: number, memory = { turnDeg: 0 }) => snapWithTurn(doc(), GROUND_LEVEL_ID, 'sofa-3', { x: 2.013, z: 0.61 }, 90, memory, undefined, { width: 2, depth: 0.9 }, shown)
    const held = place()
    expect(held.placed.snapped.back).toBe('a')
    expect(held.placed.rotationDeg).not.toBe(90)
    holdAlt(true)
    const loose = place(held.placed.rotationDeg, held.memory)
    expect(loose).toEqual({ placed: { at: { x: 2.01, z: 0.61 }, rotationDeg: held.placed.rotationDeg, snapped: {} }, memory: held.memory })
    holdAlt(false)
    expect(place(loose.placed.rotationDeg, loose.memory)).toEqual(held)
  })
})

describe('the wall and the room tool (SPEC v56 rule 11)', () => {
  const walls = () => Object.values(doc().walls).filter((w) => !['a', 'b'].includes(w.id))
  async function draw(kind: 'wall' | 'room', from: World, to: World) {
    const scene = await mounted(<DrawTool kind={kind} />)
    await scene.send('Down', from, 1)
    await scene.send('Move', to, 1)
    return scene
  }

  it('a wall drawn aslant ends where the pointer is, on no 45° line', async () => {
    await alt(true)
    const scene = await draw('wall', [-3.003, 0, -4.021], [-1.117, 0, -3.294])
    await scene.send('Up', [-1.117, 0, -3.294])
    expect(walls()).toHaveLength(1)
    expect(walls()[0]).toMatchObject({ a: { x: -3, z: -4.02 }, b: { x: -1.12, z: -3.29 } })
  })

  it('takes Alt pressed and let go in mid-drag, and Shift with it', async () => {
    useUI.setState({ objectSnap: false })
    const to: World = [-1.117, 0, -3.294]
    let scene = await draw('wall', [-3.003, 0, -4.021], to)
    await alt(true)
    // As core/noSnap tells the tool: the pointer's last move again.
    await scene.send('Move', to, 1, false, true)
    await scene.send('Up', to, 0, false, true)
    expect(walls()[0]).toMatchObject({ a: { x: -3, z: -4 }, b: { x: -1.12, z: -3.29 } })
    await scene.unmount()
    useHouse.getState().load(house())
    scene = await draw('wall', [-3.003, 0, -4.021], to)
    await alt(false)
    await scene.send('Move', to, 1)
    await scene.send('Up', to)
    expect(walls()[0]).toMatchObject({ a: { x: -3, z: -4.02 }, b: { z: -4.02 } })
  })

  it('a Curve does not leave from a wall it begins beside', async () => {
    useWallSettings.setState({ look: 'curve' })
    await alt(true)
    const scene = await draw('wall', [-0.204, 0, 0.1], [-2, 0, 2])
    await scene.send('Up', [-2, 0, 2])
    expect(walls()).toHaveLength(1)
    expect(walls()[0]).toMatchObject({ a: { x: -0.2, z: 0.1 }, bulge: 0 })
  })
})

describe('what moves by steps (SPEC v56 rule 12)', () => {
  it('an arrow takes the fine step, and tells its object so', async () => {
    const asked: [number, true?][] = []
    const kept: (number | null)[] = []
    const scene = await mounted(
      <ArrowHandle name="size" at={{ x: 0, y: 0, z: 0 }} direction={{ x: 1, y: 0, z: 0 }} value={1} rule={{ min: 0, max: 9, ...METRE_STEPS }} format={String} onDrag={(...to) => void asked.push(to)} onEnd={(value) => kept.push(value)} label="Size" />,
    )
    await scene.frame()
    await dragArrow(scene, 'size', [[3.337, 0, 0]])
    await alt(true)
    await dragArrow(scene, 'size', [[3.337, 0, 0]])
    expect(asked).toEqual([[4.35], [4.34, true]])
    expect(kept).toEqual([4.35, 4.34])
  })

  it('a selection is moved and turned by the fine step', () => {
    useUI.getState().setSelected([{ kind: 'wall', id: 'a' }])
    const nothing = { handle: false, tag: { selection: { kind: 'wall' as const, id: 'a' } }, point: { x: 2, z: 0 } }
    const gestures = createGestures({ under: () => nothing, onPlane: ({ x, y }) => ({ x: x / 100, z: y / 100 }), project: ({ x, z }) => ({ x: x * 100, y: z * 100 }) })
    const at = (x: number, y: number) => ({ x, y, button: 0, buttons: 1, shiftKey: false, timeStamp: 0, isPrimary: true })
    holdAlt(true)
    gestures.down(at(200, 0))
    gestures.move(at(233, 41))
    expect(useGroupDrag.getState().drag?.placement.offset).toEqual({ x: 0.33, z: 0.41 })
    gestures.cancel()
  })
})

describe('closing an outline with Alt held (SPEC v56 rule 14)', () => {
  // The rig's screen is 100 pixels: from this high above the plane a pixel is 1.5 cm there, and 8 of them 12 cm.
  const [NEAR, FAR]: [number, number] = [0.1, 0.17]
  async function outline(tool: ReactNode, y: number, back: number) {
    const scene = await mounted(tool)
    scene.camera().position.set(0, y + 1, 0)
    scene.camera().updateMatrixWorld()
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5 + back, -0.5]]) await scene.click([x, y, z])
  }
  const outlines: Record<string, { tool: ReactNode; y: () => number; level?: string; made: () => number }> = {
    'a floor': { tool: <FloorTool />, y: () => 0, made: () => Object.keys(doc().floors).length - 1 },
    'an opening in a floor': { tool: <VoidTool />, y: () => doc().levels[0].height + 0.2, level: 'up', made: () => Object.keys(doc().voids).length },
    'a roof': { tool: <RoofTool />, y: () => doc().levels[0].height, made: () => Object.keys(doc().roofs).length },
  }
  beforeEach(() => useUI.setState({ objectSnap: false, roofPreset: null, roofStyle: 'flat' } as never))

  it.each(Object.entries(outlines))('%s: within 8 px of its first point, and no further', async (_, { tool, y, level, made }) => {
    if (level) useUI.setState({ activeLevelId: level })
    await alt(true)
    await outline(tool, y(), FAR)
    expect(made()).toBe(0)
    await rig!.unmount()
    useRoofDraft.getState().setNodes([])
    await outline(tool, y(), NEAR)
    expect(made()).toBe(1)
  })

  it('the knife: within reach of its first point, once it may close', () => {
    useShapeTool.setState({ kind: 'knife', draw: 'points' } as never)
    const onWall = (along: number, y: number) => ({ hit: { wallId: 'a', along, y, side: 'left', point: { x: along, z: 0 } }, ray: new Ray(new Vector3(along, y, -5), new Vector3(0, 0, 1)), reachAt: () => 0.05 }) as Parameters<typeof knifeClick>[0]
    holdAlt(true)
    for (const [x, y] of [[0.313, 1.127], [0.713, 1.127], [0.713, 1.527]]) knifeClick(onWall(x, y))
    const [first] = useKnife.getState().outline!.points
    expect(Math.abs(first.z)).toBeCloseTo(1.13, 9)
    expect(knifePoint(onWall(0.38, 1.13))!.at).not.toEqual(first)
    expect(knifePoint(onWall(0.33, 1.15))!.at).toEqual(first)
    knifeClick(onWall(0.33, 1.15))
    expect(useKnife.getState().outline).toMatchObject({ closed: true, points: { length: 3 } })
  })
})
