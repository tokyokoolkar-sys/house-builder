// Typed sizes (SPEC v14 rule 11): what the keys a drawing takes mean, as plain metres. Pure, tested.
import { lotHalf, type HasLot } from '../../core/lot'
import type { Vec2 } from '../../core/types'

/** A typed size in metres: `a` alone, or `a` by `b` (a room's two sides). */
export interface TypedSize {
  a: number
  b?: number
}

/** A finished number: "4", "4.", "4.2", ".5". */
const PLAIN_WHOLE = /^(?:\d+\.?\d*|\.\d+)$/
/** A finished number in centimetres: "420cm", "4.2cm". */
const CM_WHOLE = /^(?:\d+|\d+\.\d+|\.\d+)cm$/
/** The start of a plain number: "4", "4.", ".", ".5". */
const PLAIN_START = /^(?:\d+\.?\d*|\.\d*)$/
/** The start of a centimetre number: "420c", "420cm" (the unit only after a digit). */
const CM_START = /^(?:\d+|\d+\.\d+|\.\d+)(?:c|cm)$/

const whole = (part: string): boolean => PLAIN_WHOLE.test(part) || CM_WHOLE.test(part)
const startsPart = (part: string): boolean => PLAIN_START.test(part) || CM_START.test(part)

/** Metres from a part: centimetres when it ends with "cm". */
function metres(part: string): number {
  return part.endsWith('cm') ? Number(part.slice(0, -2)) / 100 : Number(part)
}

/** Both sides must be longer than nothing; a zero size is no size. */
function positive(size: TypedSize): TypedSize | null {
  return size.a > 0 && (size.b === undefined || size.b > 0) ? size : null
}

/** The size a text stands for, or null while it does not stand for one. Spaces are ignored. */
export function parseSize(text: string): TypedSize | null {
  const parts = text.toLowerCase().replace(/\s+/g, '').split('x')
  if (parts.length > 2 || !whole(parts[0])) return null
  if (parts.length === 1 || parts[1] === '') return positive({ a: metres(parts[0]) })
  if (!whole(parts[1])) return null
  return positive({ a: metres(parts[0]), b: metres(parts[1]) })
}

/** Whether the text is the start of something parseSize could accept. */
function startsSize(text: string): boolean {
  const parts = text.split('x')
  if (parts.length === 1) return startsPart(text)
  if (parts.length > 2 || !whole(parts[0])) return false
  return parts[1] === '' || startsPart(parts[1])
}

/** The text with the character added, if the result still starts a size; otherwise the text as it was. */
export function appendKey(text: string, char: string): string {
  const next = text + char.toLowerCase()
  return startsSize(next) ? next : text
}

/** The point `length` metres from `from`, towards `towards`; +x when the two are the same spot. */
export function pointAlong(from: Vec2, towards: Vec2, length: number): Vec2 {
  const dx = towards.x - from.x
  const dz = towards.z - from.z
  const d = Math.hypot(dx, dz)
  const ux = d > 0 ? dx / d : 1
  const uz = d > 0 ? dz / d : 0
  return { x: from.x + ux * length, z: from.z + uz * length }
}

/** A room corner `a` along x and `b` along z from `start`, towards the side `pointer` is on (level counts as positive). */
export function cornerAlong(start: Vec2, pointer: Vec2, a: number, b: number): Vec2 {
  const sx = pointer.x >= start.x ? 1 : -1
  const sz = pointer.z >= start.z ? 1 : -1
  return { x: start.x + sx * a, z: start.z + sz * b }
}

/**
 * The end of a run from `from` to `to`, shortened along that same line until it is on the lot (SPEC v14 rule 11:
 * a length runs along the drag's direction, so it never bends). `from` is on the lot already.
 */
export function shortenToLot(lot: HasLot, from: Vec2, to: Vec2): Vec2 {
  const half = lotHalf(lot)
  let t = 1
  for (const axis of ['x', 'z'] as const) {
    const d = to[axis] - from[axis]
    if (d === 0) continue
    const edge = d > 0 ? half[axis] : -half[axis]
    t = Math.min(t, Math.max(0, (edge - from[axis]) / d))
  }
  const clamp = (v: number, h: number) => Math.min(h, Math.max(-h, v))
  // Not shortened, it ends on `to` itself: gone to along the line it would be a last digit beside it (v56).
  if (t === 1) return { x: clamp(to.x, half.x), z: clamp(to.z, half.z) }
  return { x: clamp(from.x + (to.x - from.x) * t, half.x), z: clamp(from.z + (to.z - from.z) * t, half.z) }
}
