// v36 (SPEC v36 rule 11): a straight wall side's face in the world, so the card's handles and clicks speak face metres
// (x along from the wall's start node, y up from its bottom), as phase A's engine does. Pure: plain numbers only.
import type { Side, Wall } from '../../../core/types'
import { wallSides } from '../../../core/wallFaces'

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

/** Face metres rounded to a centimetre, as a handle drags and a click places. */
export const roundCentimetre = (metres: number): number => Math.round(metres * 100) / 100
