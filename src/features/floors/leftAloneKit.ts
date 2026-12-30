// What a change does not touch is left as it was drawn (v57): the kinds of change and the comparison of the tests of that
// (leftAlone*.test.tsx). After every change all that the walls, floors, slabs and ceilings draw is what they draw in that house when
// nothing was ever worked out before: the same triangles, texture and paint. For that each time all of the app's modules are loaded
// anew, with nothing kept in them.
import { act, createElement, Fragment } from 'react'
import type { BufferAttribute, Material, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { CUTAWAY_MODES, OPENING_PRESETS, SLAB_THICKNESS } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { addLevel, deleteLevel } from '../../core/levels'
import { rimKey } from '../../core/slabPaint'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Id, Vec2, Wall, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { newRoof } from '../roofs/room'
import { newShape } from '../shapes/shapeRules'
import { moveJunction } from '../walls/junction'
import { addOpening, at, wall } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { FloorsLayer } from './FloorsLayer'

/** Numbers from 0 to 1, the same ones each time (mulberry32). */
function dice(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Three storeys of rooms in a grid, some houses askew, and a wall that goes on up through the floor over it. */
function house(roll: () => number): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 }, { id: 'top', height: 2.6 })
  const [across, askew] = [2 + Math.floor(roll() * 2), roll() < 0.5 ? 0 : 0.4]
  const corners = Array.from({ length: across + 1 }, (_, i) => Array.from({ length: 3 }, (_, j) => at(i * 4 + askew * (roll() - 0.5), j * 3.5 + askew * (roll() - 0.5))))
  for (const { id: levelId } of doc.levels)
    for (let i = 0; i <= across; i++)
      for (let j = 0; j <= 2; j++)
        for (const [name, m, n] of [['x', i + 1, j], ['z', i, j + 1]] as const) {
          if (m > across || n > 2) continue
          const [a, b, id] = [corners[i][j], corners[m][n], `${levelId}-${name}${i}${j}`]
          doc.walls[id] = { ...wall(id, [a.x, a.z, b.x, b.z]), levelId }
        }
  doc.walls['up-z00'].height = 3.4
  return doc
}

const store = () => useHouse.getState()
const HUES = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12', '#16a085'] as const
type Roll = () => number
type Step = (d: HouseDoc, roll: Roll, name: string) => void

const one = <Part>(list: Record<string, Part>, roll: Roll): Part | undefined => Object.values(list)[Math.floor(roll() * Object.keys(list).length)]
const box = (x: number, z: number, w: number, d: number): Vec2[] => [at(x, z), at(x + w, z), at(x + w, z + d), at(x, z + d)]
const spot = (roll: Roll) => at(roll() * 8, roll() * 7)
const level = (d: HouseDoc, roll: Roll, from = 0) => d.levels[from + Math.floor(roll() * (d.levels.length - from))]
const hue = (roll: Roll): WallFinish => ({ kind: 'plaster', color: HUES[Math.floor(roll() * 6)] })
const roof = (d: HouseDoc, id: Id, levelId: Id, nodes: Vec2[], style: 'flat' | 'gable') =>
  void (d.roofs[id] = newRoof(id, { nodes, bulges: nodes.map(() => 0) }, { levelId, style, pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: SLAB_THICKNESS }))
/** Hides one of these, or shows it again. */
const flip = (thing: { hidden?: true } | undefined) => {
  if (thing?.hidden) delete thing.hidden
  else if (thing) thing.hidden = true
}
/** A wall's top as its storey has it, for one that is to have another. */
const plainTop = (one: Wall) => {
  for (const key of ['height', 'heightTo', 'low', 'toRoof'] as const) delete one[key]
}

export const HOUSE_STEPS = {
  'a wall end pulled': (d, roll) => {
    const { levelId, a } = one(d.walls, roll)!
    const moved = moveJunction(store().doc, levelId, a, at(a.x + (roll() - 0.5) * 2, a.z + (roll() - 0.5) * 2))
    if ('doc' in moved) for (const list of ['walls', 'openings', 'shapes', 'repeats'] as const) Object.assign(d, { [list]: moved.doc[list] })
  },
  'a wall deleted': (d, roll) => {
    const gone = one(d.walls, roll)!
    delete d.walls[gone.id]
    for (const opening of Object.values(d.openings)) if (opening.wallId === gone.id) delete d.openings[opening.id]
  },
  'a wall drawn': (d, roll, name) => {
    const [from, to] = [spot(roll), spot(roll)]
    d.walls[name] = { ...wall(name, [from.x, from.z, to.x, to.z]), levelId: level(d, roll).id }
  },
  'a wall thicker or thinner': (d, roll) => void (one(d.walls, roll)!.thickness = 0.08 + roll() * 0.4),
  'a wall painted': (d, roll) => void (one(d.walls, roll)!.finish.left = { kind: 'plaster', color: HUES[Math.floor(roll() * 6)] } as never),
  'an opening more': (d, roll, name) => void addOpening(d, name, one(d.walls, roll)!.id, 1 + roll() * 2, (['door', 'windowSmall', 'windowTall'] as const)[Math.floor(roll() * 3)]),
  'a window up through the floor': (d, roll, name) => {
    addOpening(d, name, one(d.walls, roll)!.id, 2, 'windowSmall')
    Object.assign(d.openings[name], { sill: 0.6, height: OPENING_PRESETS.windowSmall.height + 3 })
  },
  'an opening moved': (d, roll) => {
    const opening = one(d.openings, roll)
    if (opening) opening.offset += roll() - 0.5
  },
  'an opening gone': (d, roll) => void delete d.openings[one(d.openings, roll)?.id ?? ''],
  'a storey higher or lower': (d, roll) => void (level(d, roll).height = 2.4 + roll()),
  'a void': (d, roll, name) => void (d.voids[name] = { id: name, levelId: level(d, roll, 1).id, nodes: box(roll() * 5, roll() * 4, 1 + roll(), 1 + roll()), railing: false, railingFinish: DEFAULT_FINISH.steel() }),
  'a void gone': (d, roll) => void delete d.voids[one(d.voids, roll)?.id ?? ''],
  'a stair': (d, roll, name) => void (d.stairs[name] = { id: name, levelId: level({ ...d, levels: d.levels.slice(0, 2) }, roll).id, at: at(2 + roll() * 4, 2 + roll() * 3), dir: Math.floor(roll() * 4) as 0, width: 0.9, finish: DEFAULT_FINISH.stair() }),
  'a stair gone': (d, roll) => void delete d.stairs[one(d.stairs, roll)?.id ?? ''],
  'a room painted': (d, roll, name) => {
    const [floor, ceiling, edge] = [0, 0, 0].map(() => ({ kind: 'plaster', color: HUES[Math.floor(roll() * 6)] }))
    d.rooms[name] = { id: name, levelId: level(d, roll).id, at: spot(roll), floor: roll() < 0.2 ? DEFAULT_FINISH.floor('glass') : { ...floor, kind: 'tiles' }, ceiling, ...(roll() < 0.5 ? { edge } : {}) } as never
  },
  "a storey's edge painted": (d, roll) => void (level(d, roll, 1).slabEdge = { kind: 'plaster', color: HUES[Math.floor(roll() * 6)] } as never),
  'a floor drawn': (d, roll, name) => {
    d.floors[name] = { id: name, levelId: level(d, roll).id, nodes: box(roll() * 5, roll() * 4, 1 + roll() * 3, 1 + roll() * 2), height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() } as FloorShape
  },
  // In a room of its own: one that crosses a wall opens no hole in the floors beside it (pitsInRoom).
  'a floor sunk into the ground': (d, roll, name) => {
    d.floors[name] = { id: name, levelId: 'ground', nodes: box(1 + 4 * Math.floor(roll() * 2) + roll(), 1 + roll(), 1, 0.8), height: -0.4, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() } as FloorShape
  },
  'a floor gone': (d, roll) => void delete d.floors[one(d.floors, roll)?.id ?? ''],
} satisfies Record<string, Step>

/** Rather a terrace than a pitched roof, of which only the walls that go up to it are drawn here. */
const someRoof = (d: HouseDoc, roll: Roll) => {
  const flat = Object.fromEntries(Object.entries(d.roofs).filter(([, { style }]) => style === 'flat'))
  return one(roll() < 0.8 && Object.keys(flat).length ? flat : d.roofs, roll)
}

export const ROOF_STEPS = {
  'a pitched roof drawn': (d, roll, name) => {
    const { id } = level(d, roll)
    roof(d, name, id, box(-0.5, -0.5, 9 + roll() * 4, 8), 'gable')
    // One wall goes up to it at once: a roof alone changes nothing that is drawn here.
    const under = one(Object.fromEntries(Object.entries(d.walls).filter(([, { levelId }]) => levelId === id)), roll)
    if (!under) return
    plainTop(under)
    under.toRoof = true
  },
  // Beside the house and as high as the slab of the storey over it, with a wall of that storey standing on it, which gives way to it (terraces).
  'a terrace in a floor': (d, roll, name) => {
    const [k, x, z] = [Math.floor(roll() * (d.levels.length - 1)), -4 - roll(), roll() * 4]
    roof(d, name, d.levels[k].id, box(x, z, 3.5, 3), 'flat')
    if (roll() < 0.5) d.roofs[name].smoothBlend = true
    d.walls[name] = { ...wall(name, [x + 0.4, z + 1, x + 3, z + 1 + roll()]), levelId: d.levels[k + 1].id }
  },
  'a roof hidden or shown': (d, roll) => flip(someRoof(d, roll)),
  'a roof changed': (d, roll) => {
    const it = someRoof(d, roll)
    if (!it) return
    it.pitchDeg = it.pitchDegB = 15 + roll() * 30
    const less = roll() * 2
    it.nodes = it.nodes.map((p, i) => at(p.x - (i === 1 || i === 2 ? less : 0), p.z))
    it.baseOffset = it.baseOffset || roll() < 0.5 ? 0 : -0.6
  },
  'a roof gone': (d, roll) => void delete d.roofs[someRoof(d, roll)?.id ?? ''],
  'a wall up to the roof, or back': (d, roll) => {
    const pitched = Object.values(d.roofs).filter(({ style }) => style === 'gable')
    const walls = Object.values(d.walls).filter((it) => it.toRoof || pitched.some(({ levelId }) => levelId === it.levelId))
    const it = walls[Math.floor(roll() * walls.length)]
    if (!it) return
    const was = it.toRoof
    plainTop(it)
    if (!was) it.toRoof = true
  },
  'a wall with a height of its own': (d, roll) => {
    const it = one(d.walls, roll)!
    plainTop(it)
    const above = d.levels.slice(d.levels.findIndex(({ id }) => id === it.levelId) + 1)
    if (roll() < 0.3) it.low = 0.6 + roll()
    else if (roll() < 0.5 && above.length) it.heightTo = above[Math.floor(roll() * above.length)].id
    else it.height = 1.5 + roll() * 3
  },
  // Nothing but the storey's height changes, and the wall goes through the floor over it or ends under it.
  'a storey higher than a wall of its own height, or lower': (d) => {
    const it = Object.values(d.walls).find(({ levelId, height }) => height && levelId !== d.levels.at(-1)!.id)
    const of = d.levels.find(({ id }) => id === it?.levelId)
    if (of) of.height = of.height > 3 ? 2.6 : 3.6
  },
  'a wall curved': (d, roll) => void (one(d.walls, roll)!.bulge = roll() < 0.2 ? 0 : (roll() - 0.5) * 1.6),
  'a platform with a wall on it': (d, roll, name) => {
    const [{ id: levelId }, { x, z }, height] = [level(d, roll), spot(roll), 0.3 + roll() * 0.6]
    d.floors[name] = { id: name, levelId, nodes: box(x, z, 2, 2), height, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() }
    d.walls[name] = { ...wall(name, [x + 0.3, z + 0.5, x + 1.7, z + 0.5]), levelId, base: height }
  },
  'a wall stands higher or lower': (d, roll) => void (one(d.walls, roll)!.base = roll() < 0.3 ? 0 : roll()),
  'a repeat of a wall with a window': (d, roll, name) => {
    const it = one(d.walls, roll)!
    addOpening(d, name, it.id, 1 + roll(), 'windowSmall')
    d.repeats[name] = { id: name, members: [{ kind: 'wall', id: it.id }], along: { x: roll() < 0.5 ? 1 + roll() * 2 : 0, y: 0, z: 1 + roll() * 2 }, count: 2 + Math.floor(roll() * 2) }
  },
  'more or fewer in a repeat': (d, roll) => {
    const it = one(d.repeats, roll)
    if (it) it.count = it.count === 2 ? 4 : it.count - 1
  },
  'a repeat hidden or shown': (d, roll) => flip(one(d.repeats, roll)),
  'a repeat gone': (d, roll) => void delete d.repeats[one(d.repeats, roll)?.id ?? ''],
} satisfies Record<string, Step>

const cutBox = (d: HouseDoc, id: Id, levelId: Id, middle: Vec2, lift: number, height: number) =>
  void (d.shapes[id] = { ...newShape(id, levelId, 'box', 'cut', middle), lift, size: { x: 0.9, y: height, z: 0.8 } })

export const CUT_STEPS = {
  'a cut through a wall': (d, roll, name) => {
    const { a, b, levelId } = one(d.walls, roll)!
    cutBox(d, name, levelId, at((a.x + b.x) / 2, (a.z + b.z) / 2), 0.8, 1)
  },
  'a cut through a slab': (d, roll, name) => cutBox(d, name, level(d, roll, 1).id, spot(roll), -0.6, 1.2),
  'a cut moved': (d, roll) => {
    const it = one(d.shapes, roll)
    if (it) it.at = at(it.at.x + roll() - 0.5, it.at.z + roll() - 0.5)
  },
  "a cut's rim painted": (d, roll, name) => {
    const { id } = level(d, roll, 1)
    cutBox(d, name, id, spot(roll), -0.6, 1.2)
    d.shapes[name].rims = { [rimKey(d, id, id)]: hue(roll) }
  },
  'a cut gone': (d, roll) => void delete d.shapes[one(d.shapes, roll)?.id ?? ''],
  "a void's rim painted": (d, roll, name) => {
    if (!Object.keys(d.voids).length) HOUSE_STEPS['a void'](d, roll, name)
    one(d.voids, roll)!.rim = hue(roll)
  },
  "a stair's rim painted": (d, roll, name) => {
    if (!Object.keys(d.stairs).length) HOUSE_STEPS['a stair'](d, roll, name)
    one(d.stairs, roll)!.rim = hue(roll)
  },
  'a wall hidden or shown': (d, roll) => flip(one(d.walls, roll)),
  'a floor hidden or shown': (d, roll, name) => {
    if (!Object.keys(d.floors).length) HOUSE_STEPS['a floor drawn'](d, roll, name)
    else flip(one(d.floors, roll))
  },
} satisfies Record<string, Step>

/** What nothing here is drawn by: parts away from the house, and hidden ones whose holes stay open. */
export const OTHER_STEPS = {
  'a tree': (d, roll, name) => void (d.furniture[name] = { id: name, levelId: 'ground', kind: 'treeRound', at: at(-6 - roll(), 2), rotationDeg: 0, width: 2, depth: 2, height: 4, finish: DEFAULT_FINISH.wall() } as never),
  'an opening, a void or a stair hidden or shown': (d, roll) => flip(one<{ hidden?: true }>({ ...d.openings, ...d.voids, ...d.stairs }, roll)),
  'a column': (d, roll, name) => void (d.columns[name] = { id: name, levelId: 'ground', at: at(-6 - roll(), -3), section: 'round', width: 0.3, height: 2.8, finish: DEFAULT_FINISH.steel() }),
  'a railing': (d, roll, name) => void (d.railings[name] = { id: name, levelId: level(d, roll).id, nodes: [spot(roll), at(9 + roll(), 9)], kind: 'glass', height: 1, finish: DEFAULT_FINISH.steel() }),
} satisfies Record<string, Step>

/** What is done by more than one change of the house, or is none. */
export const PAGE_STEPS = {
  'a storey added on top': () => {
    const under = store().doc.levels.at(-1)!.id
    if (!addLevel()) return
    const { id } = store().doc.levels.at(-1)!
    store().commit('Walls', (d) => {
      for (const it of Object.values(d.walls)) if (it.levelId === under && !it.heightTo) d.walls[`${id}-${it.id}`] = { ...structuredClone(it), id: `${id}-${it.id}`, levelId: id }
    })
  },
  'a storey taken away': () => void (store().doc.levels.length > 3 && deleteLevel(store().doc.levels.at(-1)!.id)),
  'another storey worked on': (roll) => useUI.setState({ activeLevelId: level(store().doc, roll).id }),
  'the walls down, cut away or up': (roll) => useUI.setState({ cutaway: CUTAWAY_MODES[Math.floor(roll() * CUTAWAY_MODES.length)] }),
} satisfies Record<string, (roll: Roll) => void>

const STEPS: Record<string, Step> = { ...HOUSE_STEPS, ...ROOF_STEPS, ...CUT_STEPS, ...OTHER_STEPS }
const PAGE: Record<string, (roll: Roll) => void> = PAGE_STEPS
const KINDS = [...Object.keys(STEPS), ...Object.keys(PAGE)]

const paint = (material: Material) => {
  const { type, name, color, roughness, transparent, opacity, side, visible, map } = material as MeshStandardMaterial
  return [type, name, color?.getHexString(), roughness, transparent, opacity, side, visible, map?.name].join()
}
const drawn = (object: Object3D | null): boolean => !object || (object.visible && drawn(object.parent))
const told = (object: Object3D | null): string => (object ? `${object.userData.pick ? JSON.stringify(object.userData.pick) : ''}${told(object.parent)}` : '')

interface Drawn {
  /** what it is, how many triangles it has and what each of them wears */
  what: string
  /** of each corner its place in the world and in the texture */
  numbers: number[]
  /** where its paints begin and end, in triangles */
  paints: readonly (readonly [from: number, to: number])[]
}

/** Every mesh that is drawn, its triangles in the order they are made in. */
function picture(rig: Rig): Drawn[] {
  return rig
    .find((o): o is Mesh => (o as Mesh).isMesh && drawn(o))
    .map((mesh) => {
      const { geometry, matrixWorld } = mesh
      const [position, uv] = ['position', 'uv'].map((name) => geometry.getAttribute(name) as BufferAttribute | undefined)
      const order = geometry.index
      const count = order?.count ?? position!.count
      const numbers = Array.from({ length: count }, (_, k) => {
        const i = order ? order.getX(k) : k
        const p = mesh.position.clone().fromBufferAttribute(position!, i).applyMatrix4(matrixWorld)
        return [p.x, p.y, p.z, uv?.getX(i) ?? 0, uv?.getY(i) ?? 0]
      }).flat()
      const worn = Array.isArray(mesh.material) ? geometry.groups.map(({ start, count: of, materialIndex }) => [start, of, paint((mesh.material as Material[])[materialIndex!])]) : paint(mesh.material)
      const paints = Array.isArray(mesh.material) ? geometry.groups.map(({ start, count: of }) => [start / 3, (start + of) / 3] as const) : [[0, count / 3] as const]
      return { what: JSON.stringify([told(mesh), mesh.castShadow, mesh.receiveShadow, count, worn]), numbers, paints }
    })
}

/**
 * How far apart a corner's place in the world and in the texture may be, in metres. The runs are known by their ends to a tenth of a
 * millimetre (levelRuns' keyOf), so one that is as good as it was keeps the texture it had.
 */
const [PLACE, TEXTURE] = [1e-5, 2e-4]
const near = (n: number, m: number, i: number) => Math.abs(n - m) < (i % 5 < 3 ? PLACE : TEXTURE)
/** Whether two meshes are the same triangles in the same paints: a cut solid comes with its triangles in one order or another (core/csg). */
function same(one: Drawn, other: Drawn): boolean {
  if (one.what !== other.what) return false
  if (one.numbers.every((n, i) => near(n, other.numbers[i], i))) return true
  const triangles = ({ numbers }: Drawn, [from, to]: readonly [number, number]) => Array.from({ length: to - from }, (_, t) => numbers.slice(15 * (from + t), 15 * (from + t + 1)))
  return one.paints.every((paint) => {
    const left = triangles(other, paint)
    return triangles(one, paint).every((triangle) => {
      // From any of its corners on, but not turned over.
      const i = left.findIndex((it) => [0, 5, 10].some((turn) => triangle.every((n, k) => near(n, it[(k + turn) % 15], k))))
      if (i >= 0) left.splice(i, 1)
      return i >= 0
    })
  })
}
/** What of the one picture is not in the other, each mesh of which stands for one alone. */
function missing(from: Drawn[], other: Drawn[]): string[] {
  const left = [...other]
  return from.flatMap((mesh) => {
    const i = left.findIndex((it) => same(mesh, it))
    if (i >= 0) left.splice(i, 1)
    return i >= 0 ? [] : [mesh.what.slice(0, 300)]
  })
}

/** The same house drawn by an app that has seen no other. */
async function anew(doc: HouseDoc): Promise<Drawn[]> {
  const { activeLevelId, cutaway } = useUI.getState()
  vi.resetModules()
  const csg = await import('../../core/csg')
  await csg.loadManifold()
  const [house, ui, walls, floors, scene] = await Promise.all([import('../../core/store'), import('../../core/ui'), import('../walls/WallsLayer'), import('./FloorsLayer'), import('../walls/testRig')])
  expect(house.useHouse).not.toBe(useHouse)
  house.useHouse.getState().load(structuredClone(doc))
  ui.useUI.setState({ activeLevelId, cutaway })
  const rig = (await scene.mountScene(createElement(Fragment, null, createElement(walls.WallsLayer), createElement(floors.FloorsLayer)))) as unknown as Rig
  await rig.frame()
  const seen = picture(rig)
  await rig.unmount()
  return seen
}

/** The words of what differs, for the message of a test that fails. */
const change = (seed: number, i: number, what: string) => `house ${seed}, change ${i}: ${what}`

/**
 * Changes some houses many times over and compares after every change. Of the changes half are of these kinds, each in turn and begun
 * elsewhere in every house, and the others of any kind, with undo and redo among them; every one of these kinds has to show at least once.
 * (30 houses of 50 changes held in each of the files when this was written.)
 */
export function leavesAlone(own: readonly string[], houses: number, changes: number) {
  const showed = new Set<string>()
  let rig: Rig
  beforeAll(async () => void (await loadManifold()))
  afterEach(() => rig.unmount())
  afterAll(() => void vi.unstubAllGlobals())

  it.each(Array.from({ length: houses }, (_, i) => i + 1))('all that is drawn is what the house alone gives, after every change: house %i', async (seed) => {
    vi.stubGlobal('window', new EventTarget())
    const [roll, ids] = [dice(seed), dice(1000 + seed)]
    // The same names each time, so that a house that fails can be made again.
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => `${Math.floor(ids() * 1e9)}-0-0-0-0`)
    store().load(house(roll))
    useUI.setState({ activeLevelId: 'top', cutaway: 'up' })
    rig = await mountScene(createElement(Fragment, null, createElement(WallsLayer), createElement(FloorsLayer)))
    await rig.frame()
    let was = picture(rig)
    for (let i = 0; i < changes; i++) {
      const { canUndo, canRedo, undo, redo, commit } = store()
      const pick = roll()
      const kind = i % 2 ? KINDS[Math.floor(roll() * KINDS.length)] : own[(seed * 7 + i / 2) % own.length]
      const what = pick < 0.5 && canRedo ? 'done again' : pick < 0.12 && canUndo ? 'undone' : kind
      await act(async () => {
        if (what === 'undone') undo()
        else if (what === 'done again') redo()
        else if (PAGE[what]) PAGE[what](roll)
        else commit(what, (d) => STEPS[what](d, roll, `new${i}`))
      })
      await rig.frame()
      const now = picture(rig)
      const alone = await anew(store().doc)
      expect([missing(now, alone), missing(alone, now)], change(seed, i, what)).toEqual([[], []])
      const other = missing(now, was).length + missing(was, now).length > 0
      if (other) showed.add(what)
      if (what in OTHER_STEPS) expect(other, change(seed, i, what)).toBe(false)
      was = now
    }
    // Some take over the usual 5 s while the computer is busy.
  }, 60_000)

  it('and every one of these kinds of change was among them, and showed', async () => {
    rig = await mountScene(null)
    expect([...own, 'undone', 'done again'].filter((what) => !showed.has(what))).toEqual([])
  })
}
