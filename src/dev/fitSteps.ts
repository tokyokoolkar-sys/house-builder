// v43 (SPEC v43 rule S1): the fit check's step finding. A step is a jog in a part's drawn edge: a short piece that turns
// sharply off two pieces running on the same way, the square notch left where one stretch of an edge was moved out to a
// wall's face and the next was not. Read from the outlines the app draws, not from the scene. Pure. Dev only.
import { pointInPolygon } from '../core/geometry'
import type { HouseDoc, Vec2 } from '../core/types'
import { drawnOutline } from '../features/floors/flush'
import { floorOutline } from '../features/floors/floorOutline'

/** One step: the part it is in (`floor:<id>`), the middle of the jog, and how far one side stands out of the other. */
export interface FitStep {
  part: string
  at: Vec2
  by: number
}

/** A part's outline as drawn, and as its own points and curves describe it (any jog in that one was drawn on purpose). */
export interface FitOutline {
  key: string
  drawn: readonly Vec2[]
  own: readonly Vec2[]
  /** v43 (W4): what is drawn beside it at its height (other floors' outlines): a jog inside or on one is hidden */
  cover?: readonly (readonly Vec2[])[]
}

export const STEP = {
  /** a jog this short or shorter is float noise */
  LEAST: 0.001,
  /** a jog longer than this is part of the shape (a wall is at most this thick) */
  MOST: 0.5,
  /** the pieces either side run on the same way within this (a cosine, 45°), and the jog turns more than it off them */
  SAME_WAY: Math.SQRT1_2,
  /** a drawn jog is the one the part was drawn with when its middle is this close to one of those */
  MATCH: 0.2,
  /** a jog's middle this close to the edge of what is drawn beside it is hidden by it */
  COVERED: 0.001,
} as const

const SAME = 1e-6

const unit = (p: Vec2, q: Vec2): Vec2 => {
  const length = Math.hypot(q.x - p.x, q.z - p.z)
  return { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
}

/** Every jog in a closed ring of points (its last point joins its first). */
export function jogs(points: readonly Vec2[]): { at: Vec2; by: number }[] {
  const ring = points.filter((p, i) => Math.hypot(p.x - points[(i + 1) % points.length].x, p.z - points[(i + 1) % points.length].z) > SAME)
  const n = ring.length
  if (n < 4) return []
  const found: { at: Vec2; by: number }[] = []
  for (let i = 0; i < n; i++) {
    const [o, p, q, r] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n], ring[(i + 2) % n]]
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    if (length <= STEP.LEAST || length > STEP.MOST) continue
    const [before, jog, after] = [unit(o, p), unit(p, q), unit(q, r)]
    if (before.x * after.x + before.z * after.z < STEP.SAME_WAY) continue
    const mean = unit({ x: 0, z: 0 }, { x: before.x + after.x, z: before.z + after.z })
    if (Math.abs(jog.x * mean.x + jog.z * mean.z) >= STEP.SAME_WAY) continue
    const by = Math.abs((q.x - p.x) * mean.z - (q.z - p.z) * mean.x)
    if (by > STEP.LEAST) found.push({ at: { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, by })
  }
  return found
}

/** The jogs drawing added to a part's outline: each in `drawn` with none of `own`'s near it. */
export function outlineSteps(part: string, drawn: readonly Vec2[], own: readonly Vec2[], cover: readonly (readonly Vec2[])[] = []): FitStep[] {
  const meant = jogs(own)
  return jogs(drawn)
    .filter(({ at }) => !meant.some((m) => Math.hypot(m.at.x - at.x, m.at.z - at.z) <= STEP.MATCH))
    .filter(({ at }) => !cover.some((ring) => pointInPolygon(at, ring) || fromRing(at, ring) <= STEP.COVERED))
    .map(({ at, by }) => ({ part, at, by }))
}

/** How far p lies from the ring's edges. */
function fromRing(p: Vec2, ring: readonly Vec2[]): number {
  let nearest = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const [ex, ez] = [b.x - a.x, b.z - a.z]
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
    nearest = Math.min(nearest, Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t))
  })
  return nearest
}

/** Every shown floor's outline, as drawn and as its own, with the floors of its level at its height as its cover. */
export function docOutlines(doc: HouseDoc): FitOutline[] {
  const shown = Object.values(doc.floors).filter((floor) => !floor.hidden && floor.nodes.length >= 3)
  const drawn = new Map(shown.map((floor) => [floor.id, drawnOutline(doc, floor)]))
  return shown.map((floor) => ({
    key: `floor:${floor.id}`,
    drawn: drawn.get(floor.id)!,
    own: floorOutline(floor),
    cover: shown.filter((o) => o.id !== floor.id && o.levelId === floor.levelId && o.height === floor.height).map((o) => drawn.get(o.id)!),
  }))
}

/** Every step in these outlines. */
export const fitSteps = (outlines: readonly FitOutline[]): FitStep[] => outlines.flatMap((o) => outlineSteps(o.key, o.drawn, o.own, o.cover))
