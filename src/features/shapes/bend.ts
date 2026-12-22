// A prism on a curved wall (SPEC v50 rule 16): its outline wraps along the face, and it goes in towards the arc's centre
// or out from it. The face is told by one number, its radius: over 0 where it bows out at you, under 0 where it is
// hollow. A point is `u` metres along the face from where the frame stands and `d` out of it. Pure.
import type { Side, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcOf, type Curve } from '../walls/arc'

/** the tightest face anything is wrapped on, metres; and how near its arc's centre a prism may reach */
export const TIGHTEST = 0.1
/** the most a drawn chord is off its arc, and the most it turns: as smooth as the walls are drawn (arc.ts) */
const CHORD_OFF = 2e-4
const CHORD_TURN = (3 * Math.PI) / 180
/** an outline goes no further round than this share of the whole circle */
const ROUND = 0.97

/** The radius of a wall's face; null for a straight wall. Under TIGHTEST, or of the wrong sign, there is no face to draw on. */
export function faceRadius(wall: Curve & Pick<Wall, 'thickness' | 'offset'>, side: Side): { radius: number; bows: 1 | -1; line: number } | null {
  const arc = arcOf(wall)
  if (!arc) return null
  // The left normal points away from the centre where the wall turns with its bow, towards it where it turns against.
  const bows = (Math.sign(arc.sweep) * (side === 'left' ? 1 : -1)) as 1 | -1
  return { radius: bows * arc.radius + wallSides(wall)[side], bows, line: arc.radius }
}

/** What a prism on that face keeps of it (FreeShape.bend); undefined on a straight wall. */
export function bendOn(wall: Curve & Pick<Wall, 'thickness' | 'offset'>, side: Side): number | undefined {
  const face = faceRadius(wall, side)
  return face ? Math.round(face.bows * Math.max(TIGHTEST, face.bows * face.radius) * 1e6) / 1e6 : undefined
}

/** Metres along a wall's face for each metre along its line, which openings and attached shapes are placed by. */
export function faceScale(wall: Curve & Pick<Wall, 'thickness' | 'offset'>, side: Side): number {
  const face = faceRadius(wall, side)
  return face ? Math.max(TIGHTEST, face.bows * face.radius) / face.line : 1
}

/** The radius a prism `width` wide is wrapped by: its own, or as much more as keeps its ends apart. */
export function wrapRadius(bend: number, width: number): number {
  return Math.sign(bend) * Math.max(TIGHTEST, Math.abs(bend), width / (2 * Math.PI * ROUND))
}

/** A point of the face or off it, in its frame: x along it and z out of it, both where the frame stands. Never past the arc's centre. */
export function bent(u: number, d: number, radius: number): { x: number; z: number } {
  const from = Math.sign(radius) * Math.max(TIGHTEST / 5, Math.sign(radius) * (radius + d))
  return { x: from * Math.sin(u / radius), z: from * Math.cos(u / radius) - radius }
}

/** The way out of the face `u` along it, unit, in the same frame. */
export const bentOut = (u: number, radius: number): { x: number; z: number } => ({ x: Math.sin(u / radius), z: Math.cos(u / radius) })

/** How far apart along the face a wrapped outline is divided. */
export const bendStep = (radius: number): number => Math.min(Math.abs(radius) * CHORD_TURN, Math.sqrt(8 * CHORD_OFF * Math.abs(radius)))

/** The deepest a prism goes in and the furthest it stands out before it reaches the arc's centre. */
export const bendReach = (bend: number | undefined): { in: number; out: number } => ({
  in: bend !== undefined && bend > 0 ? Math.max(0, bend - TIGHTEST) : Infinity,
  out: bend !== undefined && bend < 0 ? Math.max(0, -bend - TIGHTEST) : Infinity,
})
