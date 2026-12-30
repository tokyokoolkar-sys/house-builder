// v57: the street that is drawn. After a press that is the one from before, or none, until the new one is whole: one press took a
// tenth of a second in one picture, and the first of a visit nearly a whole one. It goes by what the house has now and by nothing
// else, so another press, None, Undo and another house all drop what is not finished.
import { create } from 'zustand'
import { atOnce, forAWhile, type Steps } from '../../core/steps'
import { useHouse } from '../../core/store'
import type { Lot, StreetContext } from '../../core/types'
import { type MadeStreet, madeSteps, nightOf } from './streetMade'

interface Standing {
  made: MadeStreet
  /** what it was made of */
  of: string
  /** a first one is not, until its shaders are made */
  shown: boolean
}

interface StandingState {
  standing: Standing | null
  /** the house has a street and none is shown yet: what goes with one, the haze beyond the lot, waits for it */
  coming: boolean
}

export const useStanding = create<StandingState>()(() => ({ standing: null, coming: false }))

let making: { steps: Steps<MadeStreet>; of: string } | null = null
/** the layer has just come: it has the street that the house has, and no one waits for a press */
let fresh = true

/** A street and all that is lit in it: when the sun goes down the lights are there. */
function* wholeSteps(lot: Lot, context: StreetContext): Steps<MadeStreet> {
  const made = yield* madeSteps(lot, context)
  yield
  nightOf(made)
  return made
}

/** Another lot under the street, or a house that was just loaded: what stood there does not fit, so its street is made in the same picture. */
function fitsNoMore(before: Standing | null, lot: Lot): boolean {
  const { past, future } = useHouse.getState()
  return (past.length === 0 && future.length === 0) || (before !== null && before.made.lot !== lot)
}

/** The house has this street now, or none; `of` says all it is made of. */
export function haveStreet(lot: Lot, context: StreetContext | undefined, of: string): void {
  making = null
  const first = fresh
  fresh = false
  const { standing } = useStanding.getState()
  const before = standing?.shown ? standing : null
  if (!context) useStanding.setState({ standing: null, coming: false })
  else if (before?.of === of) useStanding.setState({ standing: before, coming: false })
  else if (first || fitsNoMore(before, lot)) useStanding.setState({ standing: { made: atOnce(madeSteps(lot, context)), of, shown: true }, coming: false })
  else {
    making = { steps: wholeSteps(lot, context), of }
    useStanding.setState({ standing: before, coming: before === null })
  }
}

/** The layer is gone, and its street with it. */
export function letGoOfStreet(): void {
  making = null
  fresh = true
  useStanding.setState({ standing: null, coming: false })
}

export const isMaking = (): boolean => making !== null

/** Goes on with the one that is being made, for `ms`. Whole, it takes the place of the one before; a first one is `hidden` until showStreet. */
export function makeOn(ms: number, hidden: boolean): void {
  if (!making) return
  const done = forAWhile(making.steps, ms)
  if (!done) return
  const { of } = making
  making = null
  const shown = useStanding.getState().standing !== null || !hidden
  useStanding.setState({ standing: { made: done.made, of, shown }, coming: !shown })
}

/** A first street has its shaders: it is there, if it still is the one. */
export function showStreet(made: MadeStreet): void {
  const { standing } = useStanding.getState()
  if (standing?.made === made && !standing.shown) useStanding.setState({ standing: { ...standing, shown: true }, coming: false })
}
