// v57: what HandsAhead makes the shaders of, and in what order.
import { MarksAhead } from '../../scene/MarksAhead'
import { FinishesAhead } from '../finishes/FinishesAhead'
import { partRecord } from './kinds'
import type { Piece } from './kinds/record'
import { ROW, type PartId } from './kinds/row'

/** What most of the row's parts have in common, and all a wall, a room and a floor need; then what each has of its own, in the row's order. */
export const PARTS: readonly Piece[] = [MarksAhead, FinishesAhead, ...ROW.flatMap(({ id }) => partRecord(id)?.ahead ?? [])]

/**
 * The next to make: of what the part in the hand has, the framed picture's before the others and all of them at once (one after the
 * other, each would wait for the driver anew); with none of its own left, the line as it stands.
 */
export function nextPieces(done: ReadonlySet<Piece>, part: PartId | null, framed: string | null): readonly Piece[] {
  const own = partRecord(part)?.ahead?.filter((piece) => !done.has(piece)) ?? []
  const pictured = own.filter(({ look }) => look !== undefined && look === framed)
  if (pictured.length > 0) return pictured
  const next = own[0] ?? PARTS.find((piece) => !done.has(piece))
  return next ? [next] : []
}
