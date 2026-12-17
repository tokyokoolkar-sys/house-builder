// v36 (SPEC v36 rule 14): a freestanding screen, the railing kind that carries one pattern facade. Its face is the
// polyline unfolded: x along the line from its first node, y up from the railing's foot, as long as its segments put
// together and as high as the railing, with no openings. The copies are laid out once over that face, so drivers,
// offsets and bands run on round its corners; each segment draws the stretch [s0, s1] of it. The cells stand centred
// on the line (no wall is behind them), so both faces see the same copies. Pure: plain numbers, no React, no three.
import { RAILING_CORNER_TURN } from '../../../core/constants'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, FacadePattern, Railing, Vec2 } from '../../../core/types'
import { presetNamed } from '../../facade/card/presets'
import type { FaceFrame } from '../../facade/card/faceFrame'
import type { RailingBox } from '../railingGeometry'
import type { PatternFace } from '../../facade/pattern/drivers'
import { layoutOf } from '../../facade/pattern/windowLayout'

/** The preset a new screen carries (SPEC v36 rule 14; decision 1). */
export const SCREEN_PRESET = 'Slats'

/** A new screen's pattern layer: the Slats preset, pulled into its limits. */
export function screenFacade(): Facade {
  const preset = presetNamed(SCREEN_PRESET)
  if (!preset || !('make' in preset)) throw new Error(`No pattern preset named ${SCREEN_PRESET}`)
  return facadeLimits(preset.make())
}

/** One segment of a screen's line: its ends, its direction on the plan, and the stretch of the face it draws. */
export interface ScreenSegment {
  a: Vec2
  b: Vec2
  /** unit direction a → b */
  ux: number
  uz: number
  /** face metres along the unfolded line where it starts and ends */
  s0: number
  s1: number
}

/** The segments of a screen's line with their stretches of the face; a segment of no length is left out. */
export function screenSegments(nodes: readonly Vec2[]): ScreenSegment[] {
  const out: ScreenSegment[] = []
  let along = 0
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]
    const b = nodes[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) continue
    out.push({ a, b, ux: (b.x - a.x) / length, uz: (b.z - a.z) / length, s0: along, s1: along + length })
    along += length
  }
  return out
}

/** v38 (SPEC v38 rule 5): a run of segments with no bend over RAILING_CORNER_TURN between them, drawn as one face. */
export interface ScreenStretch {
  segments: ScreenSegment[]
  /** face metres where it starts and ends */
  s0: number
  s1: number
}

/** The angle between two segments' directions, radians (0 for a straight run on). */
const turnBetween = (p: ScreenSegment, q: ScreenSegment) => Math.acos(Math.min(1, Math.max(-1, p.ux * q.ux + p.uz * q.uz)))

/** A screen's line cut at every bend over RAILING_CORNER_TURN (SPEC v38 rule 5); none for a line of no length. */
export function screenStretches(segments: readonly ScreenSegment[]): ScreenStretch[] {
  const out: ScreenStretch[] = []
  for (const segment of segments) {
    const last = out[out.length - 1]
    if (last && turnBetween(last.segments[last.segments.length - 1], segment) <= RAILING_CORNER_TURN) {
      last.segments.push(segment)
      last.s1 = segment.s1
    } else out.push({ segments: [segment], s0: segment.s0, s1: segment.s1 })
  }
  return out
}

/**
 * v36 E2 review: whether a line has any length to carry a screen. One with all its points in one spot has no segment:
 * it would draw nothing and could not be picked, so the tool, a node's drag and a change of kind refuse to make it.
 */
export const hasScreenLength = (nodes: readonly Vec2[]): boolean => screenSegments(nodes).length > 0

/** A screen's face: the line unfolded, as high as the railing, no openings. */
export function screenFace(railing: Pick<Railing, 'nodes' | 'height'>): PatternFace {
  const segments = screenSegments(railing.nodes)
  return { length: segments.at(-1)?.s1 ?? 0, height: Math.max(0, railing.height), openings: [] }
}

/** A screen's pattern within its limits, or null for a railing that is no screen or carries no pattern. */
export function screenPattern(railing: Pick<Railing, 'kind' | 'facade'>): FacadePattern | null {
  if (railing.kind !== 'screen' || railing.facade?.kind !== 'pattern' || !railing.facade.pattern) return null
  return facadeLimits(railing.facade).pattern ?? null
}

/** Faces whose largest push was worked out, by value; a few screens, so a short memory is enough. */
const pushes = new Map<string, number>()
const PUSHES_KEPT = 64

/**
 * The most any copy of the face is pushed out of it or back behind it, metres (v36 E2 review: a push runs −1..1, and a
 * screen has no wall behind it, so a cell pushed back stands behind the line); 0 with no push rules.
 */
export function screenPush(pattern: FacadePattern, face: PatternFace): number {
  if (!pattern.rules.some((rule) => rule.property === 'push')) return 0
  const key = JSON.stringify([pattern, face])
  const kept = pushes.get(key)
  if (kept !== undefined) return kept
  const most = layoutOf(pattern, face).reduce((top, copy) => Math.max(top, Math.abs(copy.push)), 0)
  pushes.set(key, most)
  if (pushes.size > PUSHES_KEPT) pushes.delete(pushes.keys().next().value!)
  return most
}

/**
 * How deep a screen is across its line (SPEC v36 rule 14; decision 7): the cell's depth and its largest push on either
 * side, out or back, since the cells stand centred. 0 for a railing that is no screen or carries no pattern.
 */
export function screenDepth(railing: Pick<Railing, 'kind' | 'facade' | 'nodes' | 'height'>): number {
  const pattern = screenPattern(railing)
  return pattern ? pattern.cell.d + 2 * screenPush(pattern, screenFace(railing)) : 0
}

/** A screen's pick box is never thinner than this, metres, so a thin cell is still easy to click. */
export const SCREEN_PICK_MIN = 0.05

/**
 * One box per segment, centred on the line, as long as the segment and as high as the screen, as thick as the screen is
 * deep (screenDepth: the cells pushed out or back inside it; at least SCREEN_PICK_MIN): what a click on a screen meets
 * whatever its copies (none, or all left out), and the railing tool's ghost. Heights from the railing's foot.
 */
export function screenBoxes(railing: Pick<Railing, 'kind' | 'facade' | 'nodes' | 'height'>): RailingBox[] {
  const thickness = Math.max(screenDepth(railing), SCREEN_PICK_MIN)
  return screenSegments(railing.nodes).map((segment) => {
    const half = (segment.s1 - segment.s0) / 2
    return {
      part: 'body',
      x: segment.a.x + segment.ux * half,
      y: railing.height / 2,
      z: segment.a.z + segment.uz * half,
      length: 2 * half,
      height: railing.height,
      thickness,
      yaw: Math.atan2(-segment.uz, segment.ux),
    }
  })
}

/** The out of a segment's face, on the plan: the run's direction turned so (along, up, out) is right-handed. */
export const segmentOut = (segment: Pick<ScreenSegment, 'ux' | 'uz'>): [number, number] => [-segment.uz + 0, segment.ux + 0]

/**
 * One segment's face frame in face metres of the whole unfolded line (the card's handles and clicks): its origin is
 * where x = 0 would be on the segment's line, at the railing's foot (world height `bottom`), so a face point of its
 * stretch lands on the segment.
 */
export function segmentFrame(segment: ScreenSegment, bottom: number): FaceFrame {
  const out = segmentOut(segment)
  return {
    origin: [segment.a.x - segment.ux * segment.s0, bottom, segment.a.z - segment.uz * segment.s0],
    along: [segment.ux, segment.uz],
    out,
    length: segment.s1 - segment.s0,
  }
}
