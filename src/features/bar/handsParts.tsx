// v57: what HandsAhead makes the shaders of, and in what order.
import type { FC, ReactNode } from 'react'
import { MarksAhead } from '../../scene/MarksAhead'
import { FinishesAhead } from '../finishes/FinishesAhead'
import { partRecord } from './kinds'
import { ROW, type PartId } from './kinds/row'

/** What most of the row's parts have in common; then what each has of its own, in the row's order. */
export const PARTS: readonly FC[] = [MarksAhead, FinishesAhead, ...ROW.flatMap(({ id }) => partRecord(id)?.ahead ?? [])]

/** Something to draw for its shaders. */
export interface Step {
  /** tells it from every other, for as long as the page is open */
  name: string
  drawn: ReactNode
  /** of what is in the hand: whoever took it is about to need it, so it does not wait for the hand to be still */
  held: boolean
  /** all that the framed picture needs: it goes before Bounced light, where that is being turned on (SPEC v57 rule 56) */
  first: boolean
}

/**
 * How many sorts go in one compile of what is first: side by side they take less time, and one picked meanwhile waits for no more. No
 * picture has more than these: what is over is begun only when the rest is done, and a click at once is there before it.
 */
export const TOGETHER = 12

const pieceName = (Piece: FC) => String(PARTS.indexOf(Piece))

const MARKS = pieceName(MarksAhead)

/** the name of the step that makes all a part's framed picture needs */
export const pictureName = (part: PartId | null, look: string | null): string => `${part}:${look}`

/**
 * The next to make. For whatever part is in the hand first all at once that its framed picture shows and leaves; then the marks every tool
 * draws, in a turn of their own, or a picture picked at once would wait for them with the one before it; then what its other pictures have,
 * one after the other; then the line as it stands.
 */
export function nextStep(done: ReadonlySet<string>, part: PartId | null, look: string | null): Step | null {
  const record = partRecord(part)
  const name = pictureName(part, look)
  const First = record?.First
  if (First && !done.has(name)) return { name, held: true, first: true, drawn: <First look={look} /> }
  if (record && !done.has(MARKS)) return { name: MARKS, held: true, first: true, drawn: <MarksAhead /> }
  const waits = (Piece: FC) => !done.has(pieceName(Piece))
  const own = record?.ahead?.find(waits)
  const Next = own ?? PARTS.find(waits)
  return Next ? { name: pieceName(Next), held: own !== undefined, first: false, drawn: <Next /> } : null
}
