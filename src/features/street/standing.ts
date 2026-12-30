// v57: the street that is drawn. After a press that is the one from before, or none, until the new one is whole: one press took a
// tenth of a second in one picture, and the first of a visit nearly a whole one. It goes by what the house has now and by nothing
// else, so another press, None, Undo and another house all drop what is not finished.
import { create } from 'zustand'
import { useClayStore } from '../../core/clay'
import { atOnce, forAWhile, type Steps } from '../../core/steps'
import { useHouse } from '../../core/store'
import type { Lot, StreetContext } from '../../core/types'
import { paint } from './neighbours/neighbourGeometry'
import { paletteFor } from './neighbours/paints'
import { type MadeStreet, madeSteps, nightOf } from './streetMade'

interface Whole {
  made: MadeStreet
  /** what it was made of */
  of: string
}

interface Standing extends Whole {
  /** a first one is not, until all it is drawn with is made */
  shown: boolean
}

interface StandingState {
  standing: Standing | null
  /** the one that takes its place, as soon as the shapes it brings are set up */
  next: Whole | null
  /** the house has a street and none is shown yet: what goes with one, the haze beyond the lot, waits for it */
  coming: boolean
}

export const useStanding = create<StandingState>()(() => ({ standing: null, next: null, coming: false }))

let making: { steps: Steps<MadeStreet>; of: string } | null = null
/** the layer has just come: it has the street that the house has, and no one waits for a press */
let fresh = true

/** A street, its houses painted, and all that is lit in it: when the sun goes down the lights are there. */
function* wholeSteps(lot: Lot, context: StreetContext): Steps<MadeStreet> {
  const made = yield* madeSteps(lot, context)
  for (const houses of Object.values(made.houses)) {
    yield
    paint(houses, paletteFor(useClayStore.getState().clay))
  }
  // Where each shape reaches, which the picture it first shows in asks for: the street's shadow and what the camera sees go by it.
  for (const shape of new Set([...Object.values(made.houses), ...made.plants.map(({ geometry }) => geometry)])) {
    yield
    if (!shape.boundingBox) shape.computeBoundingBox()
    if (!shape.boundingSphere) shape.computeBoundingSphere()
  }
  yield
  nightOf(made)
  // What it is drawn with then comes into the scene, four hundred meshes at once: that has a picture to itself.
  yield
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
  if (!context) useStanding.setState({ standing: null, next: null, coming: false })
  else if (before?.of === of) useStanding.setState({ standing: before, next: null, coming: false })
  else if (first || fitsNoMore(before, lot)) useStanding.setState({ standing: { made: atOnce(madeSteps(lot, context)), of, shown: true }, next: null, coming: false })
  else {
    making = { steps: wholeSteps(lot, context), of }
    useStanding.setState({ standing: before, next: null, coming: before === null })
  }
}

/** The layer is gone, and its street with it. */
export function letGoOfStreet(): void {
  making = null
  fresh = true
  useStanding.setState({ standing: null, next: null, coming: false })
}

export const isMaking = (): boolean => making !== null

/**
 * Goes on with the one that is being made, for `ms`. Whole, it takes the place of the one before: with `ahead` once what it is drawn
 * with is made (showNext), and a first one stays hidden until then (showStreet).
 */
export function makeOn(ms: number, ahead: boolean): void {
  if (!making) return
  const done = forAWhile(making.steps, ms)
  if (!done) return
  const whole = { made: done.made, of: making.of }
  making = null
  const first = useStanding.getState().standing === null
  if (ahead && !first) useStanding.setState({ next: whole })
  else useStanding.setState({ standing: { ...whole, shown: !ahead }, coming: ahead })
}

/** All that the next one brings is set up: it takes the place of the one before, if it still is the next. */
export function showNext(made: MadeStreet): void {
  const { next } = useStanding.getState()
  if (next?.made === made) useStanding.setState({ standing: { ...next, shown: true }, next: null })
}

/** A first street has all it is drawn with: it is there, if it still is the one. */
export function showStreet(made: MadeStreet): void {
  const { standing } = useStanding.getState()
  if (standing?.made === made && !standing.shown) useStanding.setState({ standing: { ...standing, shown: true }, coming: false })
}
