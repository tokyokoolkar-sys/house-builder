// Curves that flow into their neighbours (SPEC v11 Q15). Pure.
// A bend is the arc's signed sagitta (walls/arc.ts): positive bows to the left of a→b. An arc is tangent
// to the edge before it when its start direction equals that edge's direction arriving at a; with α the
// signed angle from the chord to that direction (toward the chord's left), the sweep is 2α and the
// sagitta is (chord / 2)·tan(α / 2). At b the arc ends turned the other way by the same half sweep.
import { distance } from '../../core/geometry'
import type { HouseDoc, Id, RoofShape, Vec2, Wall } from '../../core/types'
import { arcLength, tangentAt, type Curve } from './arc'
import { bendWall, type InsertResult } from './graph'
import { samePoint } from './planar'

/** A bend this close to a smooth one is that smooth one, in metres of sagitta, for "Make smooth" ties. */
const SAME_BEND = 1e-3
/** Tangent arcs sweeping this close to a full half turn are refused: they would loop out of sight. */
const MAX_HALF_SWEEP = Math.PI * 0.95

const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.z * q.z

/** The sagitta that makes the arc a→b leave a along `before` (the direction arriving at a); null when none fits. */
export function bendFromStart(a: Vec2, b: Vec2, before: Vec2): number | null {
  const chord = distance(a, b)
  if (chord === 0) return null
  const d = { x: (b.x - a.x) / chord, z: (b.z - a.z) / chord }
  const left = { x: d.z, z: -d.x }
  const alpha = Math.atan2(dot(before, left), dot(before, d))
  if (Math.abs(alpha) >= MAX_HALF_SWEEP) return null
  return (chord / 2) * Math.tan(alpha / 2) + 0
}

/** The sagitta that makes the arc a→b arrive at b along `after` (the direction leaving b); null when none fits. */
export function bendFromEnd(a: Vec2, b: Vec2, after: Vec2): number | null {
  const chord = distance(a, b)
  if (chord === 0) return null
  const d = { x: (b.x - a.x) / chord, z: (b.z - a.z) / chord }
  const left = { x: d.z, z: -d.x }
  // The end direction is the chord turned away from the left by the half sweep.
  const alpha = -Math.atan2(dot(after, left), dot(after, d))
  if (Math.abs(alpha) >= MAX_HALF_SWEEP) return null
  return (chord / 2) * Math.tan(alpha / 2) + 0
}

/** The smooth bends of edge a→b: tangent to the edge before a, and to the edge after b, where those exist. */
export function smoothBends(a: Vec2, b: Vec2, before: Vec2 | null, after: Vec2 | null): number[] {
  const bends = [before && bendFromStart(a, b, before), after && bendFromEnd(a, b, after)].filter((v): v is number => v !== null)
  // One bend tangent to both counts once.
  return bends.filter((v, i) => bends.findIndex((w) => Math.abs(w - v) <= SAME_BEND) === i)
}

/** A dragged bend caught by the nearest smooth bend within `tolerance` metres, else null (SPEC v11 Q15). */
export function snapBend(raw: number, smooth: readonly number[], tolerance: number): number | null {
  let best: number | null = null
  for (const bend of smooth) if (Math.abs(bend - raw) <= tolerance && (best === null || Math.abs(bend - raw) < Math.abs(best - raw))) best = bend
  return best
}

/** "Make smooth": the smooth bend nearest the current one; null when the edge has no straight or curved neighbour to follow. */
export function smoothestBend(current: number, smooth: readonly number[]): number | null {
  return smooth.reduce<number | null>((best, bend) => (best === null || Math.abs(bend - current) < Math.abs(best - current) ? bend : best), null)
}

/** The direction of travel along a curve at its end `end` ('a' or 'b'), heading away from that end into the curve. */
function leaving(curve: Curve, end: 'a' | 'b'): Vec2 {
  if (end === 'a') return tangentAt(curve, 0)
  const t = tangentAt(curve, arcLength(curve))
  return { x: -t.x, z: -t.z }
}

/**
 * The directions a wall's neighbours give it: the one arriving at a and the one leaving b.
 * Only a single other wall of the same level meeting that end counts; at a junction of three or more, or
 * a free end, there is nothing to follow there.
 */
export function wallNeighbourDirections(doc: HouseDoc, wall: Wall): { before: Vec2 | null; after: Vec2 | null } {
  const others = Object.values(doc.walls).filter((w) => w.id !== wall.id && w.levelId === wall.levelId)
  const at = (p: Vec2) => others.filter((w) => samePoint(w.a, p) || samePoint(w.b, p))
  const [intoA] = at(wall.a).length === 1 ? at(wall.a) : []
  const [fromB] = at(wall.b).length === 1 ? at(wall.b) : []
  const reverse = (v: Vec2): Vec2 => ({ x: -v.x, z: -v.z })
  return {
    // Arriving at a along the other wall: the reverse of leaving a into it.
    before: intoA ? reverse(leaving(intoA, samePoint(intoA.a, wall.a) ? 'a' : 'b')) : null,
    after: fromB ? leaving(fromB, samePoint(fromB.a, wall.b) ? 'a' : 'b') : null,
  }
}

/** The directions a roof edge's neighbours give it: the edge before arriving at node i, and the edge after leaving node i+1. */
export function edgeNeighbourDirections(nodes: readonly Vec2[], bulges: readonly number[], i: number): { before: Vec2 | null; after: Vec2 | null } {
  const n = nodes.length
  if (n < 3) return { before: null, after: null }
  const prev: Curve = { a: nodes[(i - 1 + n) % n], b: nodes[i], bulge: bulges[(i - 1 + n) % n] ?? 0 }
  const next: Curve = { a: nodes[(i + 1) % n], b: nodes[(i + 2) % n], bulge: bulges[(i + 1) % n] ?? 0 }
  const arriving = leaving(prev, 'b')
  return {
    before: distance(prev.a, prev.b) > 0 ? { x: -arriving.x, z: -arriving.z } : null,
    after: distance(next.a, next.b) > 0 ? leaving(next, 'a') : null,
  }
}

/** The smooth bends a wall can take (SPEC v11 Q15). */
export const wallSmoothBends = (doc: HouseDoc, wall: Wall): number[] => {
  const { before, after } = wallNeighbourDirections(doc, wall)
  return smoothBends(wall.a, wall.b, before, after)
}

/** The smooth bends roof edge i can take. */
export const roofEdgeSmoothBends = (roof: Pick<RoofShape, 'nodes' | 'bulges'>, i: number): number[] => {
  const { before, after } = edgeNeighbourDirections(roof.nodes, roof.bulges, i)
  return smoothBends(roof.nodes[i], roof.nodes[(i + 1) % roof.nodes.length], before, after)
}

const ON = 0.01
const near = (p: Vec2, q: Vec2) => distance(p, q) <= ON

/** The roof edges on a wall's level that follow the wall's curve, as [roof id, edge index, same direction]. */
export function roofEdgesOnWall(doc: HouseDoc, wall: Wall): [Id, number, boolean][] {
  const found: [Id, number, boolean][] = []
  for (const roof of Object.values(doc.roofs)) {
    if (roof.levelId !== wall.levelId) continue
    roof.nodes.forEach((a, i) => {
      const b = roof.nodes[(i + 1) % roof.nodes.length]
      const bulge = roof.bulges[i] ?? 0
      if (near(a, wall.a) && near(b, wall.b) && Math.abs(bulge - wall.bulge) <= ON) found.push([roof.id, i, true])
      else if (near(a, wall.b) && near(b, wall.a) && Math.abs(bulge + wall.bulge) <= ON) found.push([roof.id, i, false])
    })
  }
  return found
}

/**
 * "Make smooth" on a wall: the wall takes its smoothest bend, and every roof edge of its level that
 * followed its curve takes the same bend, so the roof keeps sitting on it. Unchanged when the wall has no
 * neighbour to follow or already is smooth.
 */
export function smoothWall(doc: HouseDoc, wallId: Id): InsertResult {
  const wall = doc.walls[wallId]
  if (!wall) return { unchanged: true }
  const bend = smoothestBend(wall.bulge, wallSmoothBends(doc, wall))
  if (bend === null || Math.abs(bend - wall.bulge) <= SAME_BEND) return { unchanged: true }
  const result = bendWall(doc, wallId, bend)
  if (!('doc' in result)) return result
  for (const [roofId, i, same] of roofEdgesOnWall(doc, wall)) {
    const roof = result.doc.roofs[roofId]
    if (!roof) continue
    const bulges = [...roof.bulges]
    bulges[i] = same ? bend : -bend
    result.doc.roofs[roofId] = { ...roof, bulges }
  }
  return result
}
