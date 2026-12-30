// v42 phase 3 (SPEC v42 R6; v55 rule 48): the edges a click of the Railing tool can put a railing on, and the one nearest
// the pointer on screen (each edge where it is drawn: a platform's at its top, a flat roof's at the roof's). Pure.
import { levelBase, levelBelow } from '../../core/levels'
import type { HouseDoc, Id, RailingAlong, Vec2 } from '../../core/types'
import { alongEdge } from './railingFollow'

/** A pointer this many pixels from an edge on screen is on it (the snap's reach). */
export const EDGE_PIXELS = 12

/** v57 (SPEC v57 rule 11): what a click on an edge takes. */
export type RailingReach = 'edge' | 'round' | 'corners'
export const RAILING_REACHES = [
  { value: 'edge', name: 'One edge' },
  { value: 'round', name: 'All round' },
  { value: 'corners', name: 'By corners' },
] as const satisfies readonly { value: RailingReach; name: string }[]

export interface EdgeCandidate {
  along: RailingAlong
  /** the level a railing on it belongs to: its part's */
  levelId: Id
  /** the railing's points and base, as alongEdge gives them */
  nodes: Vec2[]
  base: number
  /** metres above the ground where it is drawn */
  y: number
}

/** The edges of the level's floors and platforms and of the flat roofs of the level and of the one below (standing on them). */
export function edgeCandidates(doc: HouseDoc, levelId: Id): EdgeCandidate[] {
  const below = levelBelow(doc, levelId)?.id
  const parts: Omit<RailingAlong, 'edge'>[] = [
    ...Object.values(doc.floors).filter((f) => f.levelId === levelId).map((f) => ({ kind: 'floor' as const, id: f.id })),
    ...Object.values(doc.roofs)
      .filter((r) => r.style === 'flat' && (r.levelId === levelId || r.levelId === below))
      .map((r) => ({ kind: 'roof' as const, id: r.id })),
  ]
  return parts.flatMap((part) => {
    const count = part.kind === 'floor' ? doc.floors[part.id].nodes.length : doc.roofs[part.id].nodes.length
    return Array.from({ length: count }, (_, edge) => {
      const along = { ...part, edge }
      const target = alongEdge(doc, along)
      return target ? [{ along, ...target, y: levelBase(doc, target.levelId) + target.base }] : []
    }).flat()
  })
}

/** The distance on screen from p to the segment a-b. */
function toSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

/**
 * The edge nearest the pointer on screen within `reach` pixels, or null. `project` gives a point's place on screen in
 * pixels, or null when it is behind the camera (a segment with such an end is skipped).
 */
export function nearestEdge(
  candidates: readonly EdgeCandidate[],
  project: (x: number, y: number, z: number) => { x: number; y: number } | null,
  pointer: { x: number; y: number },
  reach = EDGE_PIXELS,
): EdgeCandidate | null {
  let best: EdgeCandidate | null = null
  let nearest = reach
  for (const candidate of candidates) {
    const screen = candidate.nodes.map((p) => project(p.x, candidate.y, p.z))
    for (let k = 1; k < screen.length; k++) {
      const [a, b] = [screen[k - 1], screen[k]]
      if (!a || !b) continue
      const d = toSegment(pointer, a, b)
      if (d <= nearest) {
        nearest = d
        best = candidate
      }
    }
  }
  return best
}

export const sameEdge = (a: RailingAlong, b: RailingAlong): boolean => a.kind === b.kind && a.id === b.id && a.edge === b.edge
