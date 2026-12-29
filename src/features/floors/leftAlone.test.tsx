// v57 (letting go in time): what a change does not touch is left as it was drawn. After every one of many changes, in odd houses, all that
// the walls, floors, slabs and ceilings draw is what they draw in that house when nothing was ever worked out before: the same
// triangles, texture and paint. For that each time all of the app's modules are loaded anew, with nothing kept in them.
import { act } from 'react'
import type { BufferAttribute, Material, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { moveJunction } from '../walls/junction'
import { addOpening, at, wall } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { FloorsLayer } from './FloorsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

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

/** Three storeys of rooms in a grid, some houses askew. */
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
  return doc
}

const store = () => useHouse.getState()
const HUES = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#f39c12', '#16a085']
type Step = (d: HouseDoc, roll: () => number, name: string) => void

const one = <Part,>(list: Record<string, Part>, roll: () => number): Part | undefined => Object.values(list)[Math.floor(roll() * Object.keys(list).length)]
const box = (x: number, z: number, w: number, d: number): Vec2[] => [at(x, z), at(x + w, z), at(x + w, z + d), at(x, z + d)]
const spot = (roll: () => number) => at(roll() * 8, roll() * 7)
const level = (d: HouseDoc, roll: () => number, from = 0) => d.levels[from + Math.floor(roll() * (d.levels.length - from))]

const STEPS: Record<string, Step> = {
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
  'a tree': (d, roll, name) => void (d.furniture[name] = { id: name, levelId: 'ground', kind: 'treeRound', at: at(-6 - roll(), 2), rotationDeg: 0, width: 2, depth: 2, height: 4, finish: DEFAULT_FINISH.wall() } as never),
}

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
      return { what: JSON.stringify([told(mesh), mesh.castShadow, mesh.receiveShadow, count, worn]), numbers }
    })
}

/**
 * How far apart a corner's place in the world and in the texture may be, in metres. The runs are known by their ends to a tenth of a
 * millimetre (levelRuns' keyOf), so one that is as good as it was keeps the texture it had.
 */
const [PLACE, TEXTURE] = [1e-5, 2e-4]
const same = (one: Drawn, other: Drawn) => one.what === other.what && one.numbers.every((n, i) => Math.abs(n - other.numbers[i]) < (i % 5 < 3 ? PLACE : TEXTURE))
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
  vi.resetModules()
  const [house, ui, walls, floors, scene] = await Promise.all([import('../../core/store'), import('../../core/ui'), import('../walls/WallsLayer'), import('./FloorsLayer'), import('../walls/testRig')])
  expect(house.useHouse).not.toBe(useHouse)
  house.useHouse.getState().load(structuredClone(doc))
  ui.useUI.setState({ activeLevelId: 'top' })
  const rig = await scene.mountScene(<><walls.WallsLayer /><floors.FloorsLayer /></>)
  const seen = picture(rig as unknown as Rig)
  await rig.unmount()
  return seen
}

let rig: Rig
afterEach(() => rig.unmount())

/** how many houses are changed, and how often each (30 of 50 held when this was written) */
const [HOUSES, CHANGES] = [6, 20]
const done = new Map<string, number>()

it.each(Array.from({ length: HOUSES }, (_, i) => i + 1))('all that is drawn is what the house alone gives, after every change: house %i', async (seed) => {
  vi.stubGlobal('window', new EventTarget())
  const roll = dice(seed)
  store().load(house(roll))
  useUI.setState({ activeLevelId: 'top' })
  rig = await mountScene(<><WallsLayer /><FloorsLayer /></>)
  let was = picture(rig)
  const names = Object.keys(STEPS)
  for (let i = 0; i < CHANGES; i++) {
    const { canUndo, canRedo, undo, redo, commit } = store()
    const pick = roll()
    // Each kind in turn, begun elsewhere in every house, with undo and redo among them.
    const what = pick < 0.5 && canRedo ? 'done again' : pick < 0.15 && canUndo ? 'undone' : names[(seed * 7 + i) % names.length]
    await act(async () => (what === 'undone' ? undo() : what === 'done again' ? redo() : commit(what, (d) => STEPS[what](d, roll, `new${i}`))))
    const now = picture(rig)
    const alone = await anew(store().doc)
    expect([missing(now, alone), missing(alone, now)], `house ${seed}, change ${i}: ${what}`).toEqual([[], []])
    if (missing(now, was).length + missing(was, now).length) done.set(what, (done.get(what) ?? 0) + 1)
    was = now
  }
})

it('and every kind of change was among them, and showed', () => {
  // A tree is neither a wall nor a floor.
  expect([...Object.keys(STEPS), 'undone', 'done again'].filter((what) => !done.has(what))).toEqual(['a tree'])
})

it('a floor sunk into the ground opens the floor of its room, and closes it when it goes', async () => {
  vi.stubGlobal('window', new EventTarget())
  store().load(house(() => 0.5))
  rig = await mountScene(<FloorsLayer />)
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
  const commit = (step: (d: HouseDoc) => void) => act(async () => store().commit('a floor', step))
  await commit((d) => void (d.floors.pit = { id: 'pit', levelId: 'ground', nodes: box(1, 1, 1.5, 1), height: -0.4, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall() } as FloorShape))
  expect(whole - area()).toBeCloseTo(1.5, 3)
  await commit((d) => void delete d.floors.pit)
  expect(area()).toBeCloseTo(whole, 6)
})
