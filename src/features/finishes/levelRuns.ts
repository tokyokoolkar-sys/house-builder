// v43 (SPEC v43 J2): each level's runs, worked out once per doc (every commit makes a new one; v57: once for all in which what is
// read of them is the same: slabsRest, and the outlines of the level's floors). First the faces of
// the level's walls, as wallPrisms draws them and as the level's walls join; then the edges of its floors and of its
// rooms' slabs. An upright face of any part takes u from the first it lies in (uprightFaceUVs), else from its own.
import { useMemo } from 'react'
import { isHidden } from '../../core/lockFlags'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { restOf } from '../../core/untouched'
import { slabsRest } from '../floors/besideWindows'
import { useView } from '../../core/view'
import { drawnOf, levelSlabOutlines } from '../floors/fit'
import { wallPrisms } from '../walls/footprint'
import { wallJoins } from '../walls/joins'
import { layRuns, RunLookup, type LaidFace, type PlanFace } from './runs'

/** Runs to lay a part's upright faces by, and a key that changes when they do (for memos and cut caches). */
export interface UprightRuns {
  key: string
  runs: readonly RunLookup[]
}

export const NO_RUNS: UprightRuns = { key: '', runs: [] }

export interface LevelRuns {
  /** the walls' runs, then the floors' and rooms' edges' */
  walls: UprightRuns
  edges: UprightRuns
  /** each wall's own faces, laid as the level's runs lay them */
  own: Map<Id, UprightRuns>
  /** the walls' faces laid, in run order, and whose each is, by the same index (for the tests and the fit check) */
  wallFaces: readonly LaidFace[]
  owners: readonly Id[]
}

/** By what stands for the house, then by the level and what its floors are drawn as. */
const byRest = new WeakMap<object, Map<string, LevelRuns>>()
/** v57: and by the house itself, since every part asks: what stood for it then, and each level's. */
const byHouse = new WeakMap<HouseDoc, { rest: object; levels: Map<Id, LevelRuns> }>()
/** The runs by key, for the hooks: a key read from the doc finds what that doc worked out. */
const byKey = new Map<string, readonly RunLookup[]>()
const KEPT = 512

/** A short key for laid faces: their ends and u, to a tenth of a millimetre, and which ends are open and break, hashed. */
function keyOf(faces: readonly LaidFace[]): string {
  let [h1, h2] = [0x811c9dc5, 0x01000193]
  const mix = (value: number) => {
    const n = Math.round(value * 1e4)
    h1 = Math.imul(h1 ^ n, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ (n + 0x9e3779b9), 0x85ebca6b) >>> 0
  }
  for (const face of faces) [face.a.x, face.a.z, face.b.x, face.b.z, face.c, (face.open[0] ? 1 : 0) + (face.open[1] ? 2 : 0) + (face.breaks ? 4 : 0)].forEach(mix)
  return faces.length ? `${faces.length}:${h1.toString(36)}${h2.toString(36)}` : ''
}

/** The runs under a key, kept: the key read longest ago goes first (each doc reads the keys of the levels it left as they were). */
function kept(faces: readonly LaidFace[]): UprightRuns {
  const key = keyOf(faces)
  if (!key) return NO_RUNS
  const runs = byKey.get(key) ?? [new RunLookup(faces)]
  keep(key, runs)
  return { key, runs }
}

function keep(key: string, runs: readonly RunLookup[]) {
  byKey.delete(key)
  byKey.set(key, runs)
  if (byKey.size > KEPT) byKey.delete(byKey.keys().next().value!)
}

/** A closed outline's edges, each facing out of it (`inward`: into it, as a hole's sides face). */
function ringFaces(ring: readonly Vec2[], inward = false): PlanFace[] {
  let twice = 0
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    twice += p.x * q.z - q.x * p.z
  })
  // Counter-clockwise (x right, z up), out is to the right of each edge.
  const out = (twice > 0) !== inward ? 1 : -1
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]
    return { a, b, facing: { x: (b.z - a.z) * out, z: -(b.x - a.x) * out } }
  })
}

/** A wall's two faces in plan, piece by piece, each facing out of the wall. */
function wallFaces(wall: Wall, ends: Parameters<typeof wallPrisms>[3]): PlanFace[] {
  return wallPrisms(wall, [], 1, ends).flatMap(({ corners }) => {
    const centre = corners.reduce((sum, p) => ({ x: sum.x + p.x / corners.length, z: sum.z + p.z / corners.length }), { x: 0, z: 0 })
    return corners.flatMap((a, i) => {
      if (a.face !== 'left' && a.face !== 'right') return []
      const b = corners[(i + 1) % corners.length]
      let facing = { x: b.z - a.z, z: -(b.x - a.x) }
      if (facing.x * ((a.x + b.x) / 2 - centre.x) + facing.z * ((a.z + b.z) / 2 - centre.z) < 0) facing = { x: -facing.x, z: -facing.z }
      return [{ a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, facing }]
    })
  })
}

/** The walls' part of a level's runs. */
type WallRuns = Omit<LevelRuns, 'edges'>

/** v57: the last levels' answers, by what they were worked out from: a wall moved on one storey leaves the others' as they were. */
function lastFew<Answer>(): (key: string, work: () => Answer) => Answer {
  const known = new Map<string, Answer>()
  return (key, work) => {
    const answer = known.get(key) ?? work()
    known.delete(key)
    known.set(key, answer)
    if (known.size > LEVELS_KEPT) known.delete(known.keys().next().value!)
    return answer
  }
}
const LEVELS_KEPT = 16
const wallsKept = lastFew<WallRuns>()
const edgesKept = lastFew<UprightRuns>()

/** A level's walls laid, from the walls of the level below where they lie in them (a wall standing on another). */
function layWalls(walls: readonly Wall[], below: readonly RunLookup[]): WallRuns {
  const joins = wallJoins(walls)
  const faces: PlanFace[] = []
  const owner: Id[] = []
  for (const wall of walls) {
    const ends = joins.get(wall.id)
    if (!ends) continue
    for (const face of wallFaces(wall, ends)) {
      faces.push(face)
      owner.push(wall.id)
    }
  }
  const laid = layRuns(faces, below)
  const own = new Map<Id, LaidFace[]>()
  for (const face of laid) {
    const id = owner[face.source]
    const list = own.get(id)
    if (list) list.push(face)
    else own.set(id, [face])
  }
  return {
    walls: kept(laid),
    own: new Map([...own].map(([id, list]) => [id, kept(list)])),
    wallFaces: laid,
    owners: laid.map((face) => owner[face.source]),
  }
}

/** `drawn`: the outlines of the level's floors (drawnOn). */
function workOut(view: HouseDoc, levelId: Id, drawn: readonly Vec2[][]): LevelRuns {
  const at = view.levels.findIndex((level) => level.id === levelId)
  const below = at > 0 ? levelRuns(view, view.levels[at - 1].id).walls : NO_RUNS
  const walls = Object.values(view.walls).filter((wall) => wall.levelId === levelId && !isHidden(view, 'wall', wall))
  const laid = wallsKept(JSON.stringify([below.key, walls]), () => layWalls(walls, below.runs))
  // The edges from both levels' walls.
  const rings = [...drawn, ...levelSlabOutlines(view, levelId)]
  const edges = edgesKept(JSON.stringify([below.key, laid.walls.key, rings]), () => kept(layRuns(rings.flatMap((ring) => ringFaces(ring)), [...laid.walls.runs, ...below.runs])))
  return { ...laid, edges }
}

/** The outlines of a level's floors whose edges are laid: not a glass one's. */
const drawnOn = (view: HouseDoc, levelId: Id): Vec2[][] =>
  Object.values(view.floors)
    .filter((floor) => floor.levelId === levelId && floor.nodes.length >= 3 && !isHidden(view, 'floor', floor) && floor.finish.kind !== 'glass')
    .map((floor) => drawnOf(view, floor))

/** A level's runs under this doc (or view), worked out once. */
export function levelRuns(view: HouseDoc, levelId: Id): LevelRuns {
  const house = restOf(view)
  let asked = byHouse.get(view)
  if (asked?.rest !== house) byHouse.set(view, (asked = { rest: house, levels: new Map() }))
  let runs = asked.levels.get(levelId)
  if (!runs) asked.levels.set(levelId, (runs = runsOf(view, levelId)))
  return runs
}

function runsOf(view: HouseDoc, levelId: Id): LevelRuns {
  const rest = slabsRest(view)
  let levels = byRest.get(rest)
  if (!levels) byRest.set(rest, (levels = new Map()))
  // The outlines are told besides, as they are kept by more of the house than the slabs are (floorsRest).
  const drawn = drawnOn(view, levelId)
  const key = JSON.stringify([levelId, drawn])
  let runs = levels.get(key)
  if (!runs) levels.set(key, (runs = workOut(view, levelId, drawn)))
  // Read again for this house, so what it left as it was is not the first to go (kept).
  for (const one of [runs.walls, runs.edges, ...runs.own.values()]) if (one.key) keep(one.key, one.runs)
  return runs
}

/**
 * The runs a part of this level lays its upright faces by: its level's walls', then the walls' of the level below (a
 * floor's edge over them, W1, and what stands on it), then its level's floors' edges.
 */
export function useLevelRuns(levelId: Id | undefined): UprightRuns {
  const key = useView((view) => {
    const at = view.levels.findIndex((level) => level.id === levelId)
    if (at < 0) return ''
    const below = at > 0 ? levelRuns(view, view.levels[at - 1].id).walls.key : ''
    const here = levelRuns(view, view.levels[at].id)
    return `${here.walls.key}|${below}|${here.edges.key}`
  })
  return useMemo(() => {
    if (!key.replaceAll('|', '')) return NO_RUNS
    return { key, runs: key.split('|').flatMap((part) => (part ? lookupsOf(part) : [])) }
  }, [key])
}

/** The runs near each slab's sides, and what they were picked from: for as long as the slab keeps its sides. */
const nearOf = new WeakMap<Sides, { from: readonly RunLookup[]; runs: UprightRuns }>()
type Sides = readonly (readonly [Vec2, Vec2])[]

/**
 * v56: of the level's runs (useLevelRuns) those the upright faces along these sides, or up to `inwards` metres in from them, can
 * take u from: they are laid by these as by all, and the same object while these are the same. A wall moved anywhere changes the
 * runs of its level, and each slab of the storey was laid anew for it.
 */
export function useRunsNear(levelId: Id | undefined, sides: Sides, inwards: number): UprightRuns {
  return useView((view) => runsNear(view, levelId, sides, inwards))
}

export function runsNear(view: HouseDoc, levelId: Id | undefined, sides: Sides, inwards: number): UprightRuns {
  const at = view.levels.findIndex((level) => level.id === levelId)
  if (at < 0) return NO_RUNS
  const here = levelRuns(view, view.levels[at].id)
  const from = [here.walls, at > 0 ? levelRuns(view, view.levels[at - 1].id).walls : NO_RUNS, here.edges].flatMap(({ runs }) => runs)
  const was = nearOf.get(sides)
  if (was && was.from.length === from.length && was.from.every((runs, i) => runs === from[i])) return was.runs
  const near = from.map((runs) => runs.near(sides, inwards)).filter((faces) => faces.length)
  const key = near.map(keyOf).join('|')
  const runs = was?.runs.key === key ? was.runs : near.length ? { key, runs: near.map((faces) => new RunLookup(faces)) } : NO_RUNS
  nearOf.set(sides, { from, runs })
  return runs
}

/**
 * The runs worked out under a key. A key just read from the doc is always there (it was read last, and KEPT is far more
 * than one doc makes); one missing would lay faces by their own runs alone, so it is told.
 */
function lookupsOf(key: string): readonly RunLookup[] {
  const found = byKey.get(key)
  if (!found) console.error(`Upright runs ${key} were dropped before use: faces are laid by their own runs`)
  else keep(key, found)
  return found ?? []
}

/** The runs a wall lays its own faces by: its own faces as its level's runs lay them. */
export function useWallRuns(wall: Pick<Wall, 'id' | 'levelId'>): UprightRuns {
  const key = useView((view) => (view.walls[wall.id] && view.levels.some((level) => level.id === wall.levelId) ? (levelRuns(view, wall.levelId).own.get(wall.id)?.key ?? '') : ''))
  return useMemo(() => (key ? { key, runs: lookupsOf(key) } : NO_RUNS), [key])
}
