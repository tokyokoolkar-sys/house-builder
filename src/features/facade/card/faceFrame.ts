// v36 (SPEC v36 rule 11): a straight wall side's face in the world, so the card's handles and clicks speak face metres
// (x along from the wall's start node, y up from its bottom), as phase A's engine does; v38 a curved one in pieces along
// its line. Pure: plain numbers only.
import type { Side, Wall } from '../../../core/types'
import { wallSides } from '../../../core/wallFaces'
import { arcLength, arcOf, leftNormalAt, pointAt } from '../../walls/arc'
import { FACE_RADIUS_MIN, faceLine, linePieces } from '../facadeGeometry'

export interface FaceFrame {
  /** the face's start at its bottom, world metres */
  origin: [number, number, number]
  /** unit along the face (a → b) and out of it, in plan */
  along: [number, number]
  out: [number, number]
  length: number
}

/** The frame of one side's face of a straight wall whose bottom stands at world height `bottom`; null for no length. */
export function faceFrame(wall: Pick<Wall, 'a' | 'b' | 'thickness' | 'offset'>, side: Side, bottom: number): FaceFrame | null {
  const dx = wall.b.x - wall.a.x
  const dz = wall.b.z - wall.a.z
  const length = Math.hypot(dx, dz)
  if (length < 1e-9) return null
  const along: [number, number] = [dx / length, dz / length]
  // The left normal of a→b, as in walls/arc.ts; the right side's face looks the other way.
  const left: [number, number] = [dz / length, -dx / length]
  const sign = side === 'left' ? 1 : -1
  const reach = sign * wallSides(wall)[side]
  // + 0 turns a -0 into 0.
  return { origin: [wall.a.x + left[0] * reach, bottom, wall.a.z + left[1] * reach], along, out: [left[0] * sign + 0, left[1] * sign + 0], length }
}

/**
 * v38 (SPEC v38 rule 10): a curved wall side's face as pieces for the card's handles and clicks, as many as the drawing's
 * (linePieces) along its line (the face `gap` out, where the cells' backs stand), each flat on its chord, standing at
 * world height `bottom`. Face metres as the layout's (x along the line); none on a straight wall or a face with no length.
 */
export function curvedFacePieces(wall: Wall, side: Side, gap: number, bottom: number): FacePiece[] {
  const line = faceLine(wall, side, gap)
  if (!line || line.radius <= FACE_RADIUS_MIN) return []
  const reach = wallSides(wall)[side] + gap
  const sign = side === 'left' ? 1 : -1
  const end = arcLength(wall) * line.ratio
  const at = (x: number) => {
    const along = x / line.ratio
    const p = pointAt(wall, along)
    const n = leftNormalAt(wall, along)
    return { x: p.x + sign * n.x * reach, z: p.z + sign * n.z * reach }
  }
  const count = linePieces(end, arcOf(wall)?.sweep ?? 0)
  return Array.from({ length: count }, (_, i) => {
    const [x0, x1] = [(end * i) / count, (end * (i + 1)) / count]
    const [p, q] = [at(x0), at(x1)]
    const chord = Math.hypot(q.x - p.x, q.z - p.z) || 1
    const along: [number, number] = [(q.x - p.x) / chord, (q.z - p.z) / chord]
    // Out of the face, as a straight face's: the chord's left normal, turned for the right side (+ 0 drops a -0).
    const out: [number, number] = [sign * along[1] + 0, -sign * along[0] + 0]
    return { frame: { origin: [p.x - along[0] * x0, bottom, p.z - along[1] * x0], along, out, length: x1 - x0 }, x0, x1 }
  })
}

/** The world point at face metres (x, y), `lift` metres out of the face. */
export function faceToWorld(frame: FaceFrame, x: number, y: number, lift = 0): [number, number, number] {
  const [ox, oy, oz] = frame.origin
  return [ox + frame.along[0] * x + frame.out[0] * lift, oy + y, oz + frame.along[1] * x + frame.out[1] * lift]
}

/** A world point's face metres (its distance out of the face is dropped). */
export function worldToFace(frame: FaceFrame, [px, py, pz]: [number, number, number]): { x: number; y: number } {
  const [ox, oy, oz] = frame.origin
  return { x: (px - ox) * frame.along[0] + (pz - oz) * frame.along[1], y: py - oy }
}

/**
 * v36 (SPEC v36 rule 14): one flat stretch of a face, from x0 to x1 in face metres: a wall side's whole face, or one
 * segment of a screen's unfolded line (its frame then gives face metres of the whole line).
 */
export interface FacePiece {
  frame: FaceFrame
  x0: number
  x1: number
}

/** The piece a face point at `x` lies on: the first that reaches it, else the last. */
export const pieceAt = (pieces: readonly FacePiece[], x: number): FacePiece => pieces.find((piece) => x <= piece.x1) ?? pieces[pieces.length - 1]

/** The world point at face metres (x, y) of a face in pieces, on the piece holding x. */
export const piecesToWorld = (pieces: readonly FacePiece[], x: number, y: number, lift = 0): [number, number, number] => faceToWorld(pieceAt(pieces, x).frame, x, y, lift)

/** A line of face points as world points, bent at every joint between pieces that it crosses. */
export function pathToWorld(pieces: readonly FacePiece[], points: readonly { x: number; y: number }[], lift = 0): [number, number, number][] {
  const joints = pieces.slice(0, -1).map((piece) => piece.x1)
  const out: [number, number, number][] = []
  points.forEach((p, i) => {
    const q = points[i - 1]
    if (q && q.x !== p.x) {
      const crossed = joints.filter((x) => (x - q.x) * (x - p.x) < 0).sort((a, b) => (p.x > q.x ? a - b : b - a))
      for (const x of crossed) out.push(piecesToWorld(pieces, x, q.y + ((p.y - q.y) * (x - q.x)) / (p.x - q.x), lift))
    }
    out.push(piecesToWorld(pieces, p.x, p.y, lift))
  })
  return out
}

/** Face metres rounded to a centimetre, as a handle drags and a click places. */
export const roundCentimetre = (metres: number): number => Math.round(metres * 100) / 100
