// Houses with floors and flat roofs for the knife's tests. Turned by `turn`, so that nothing lines up with x and z by luck.
import { emptyDoc } from '../../../core/doc'
import { DEFAULT_FINISH } from '../../../core/finishes'
import type { FloorShape, FreeShape, HouseDoc, Id, RoofShape, ShapeHost, Vec2 } from '../../../core/types'
import { docWith } from '../../walls/testDocs'
import type { Pushed } from '../push'
import { faceOf, type FaceRef } from './face'
import { knifePrism } from './outline'

export const p = (x: number, z: number): Vec2 => ({ x, z })
export const round4 = (v: number): number => Math.round(v * 1e4) / 1e4 + 0
export const turned = (points: readonly Vec2[], turn: number): Vec2[] =>
  points.map(({ x, z }) => p(round4(x * Math.cos(turn) - z * Math.sin(turn)), round4(x * Math.sin(turn) + z * Math.cos(turn))))

/** 6 by 4 m, about the origin */
export const PLATE = [p(-3, -2), p(3, -2), p(3, 2), p(-3, 2)]
/** an L: the plate without its corner at +x +z */
export const ELL = [p(-3, -2), p(3, -2), p(3, 0), p(0, 0), p(0, 2), p(-3, 2)]

export const floor = (id: Id, nodes: Vec2[], patch: Partial<FloorShape> = {}): FloorShape => ({
  id,
  levelId: 'ground',
  nodes,
  finish: DEFAULT_FINISH.floor('oak'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
  ...patch,
})

export const flatRoof = (id: Id, nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape =>
  ({
    id,
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
    ...patch,
  }) as RoofShape

/** Two levels, no walls: what each test puts in is all there is. */
export function lot(floors: FloorShape[] = [], roofs: RoofShape[] = []): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  for (const one of floors) doc.floors[one.id] = one
  for (const one of roofs) doc.roofs[one.id] = one
  return doc
}

/** One room 6 by 4 m on each level. */
export function rooms(): HouseDoc {
  const doc = docWith({ n: [-3, -2, 3, -2], e: [3, -2, 3, 2], s: [3, 2, -3, 2], w: [-3, 2, -3, -2] })
  doc.levels.push({ id: 'up', height: 3 })
  for (const wall of Object.values(doc.walls)) doc.walls[`up-${wall.id}`] = { ...structuredClone(wall), id: `up-${wall.id}`, levelId: 'up' }
  return doc
}

/** A lopsided outline on a face, in its own points: an L with one long arm, so that a flip or a turn of it shows. */
export const HOOK = [p(1, 0.5), p(2.5, 0.5), p(2.5, 1), p(1.5, 1), p(1.5, 2), p(1, 2)]

/** The prism the knife makes of `points` on a face. */
export function knifed(doc: HouseDoc, ref: FaceRef, points: readonly Vec2[], push: Pushed, id = 'k'): FreeShape {
  return knifePrism(doc, faceOf(doc, ref)!, points, push, id)
}

export const on = ({ kind, id }: ShapeHost, edge = 0, levelId = 'ground'): FaceRef => ({ on: kind, id, edge, levelId })
