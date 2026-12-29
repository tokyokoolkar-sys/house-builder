// The selected stair's arrows (SPEC v7 Q2, v55 rules 25 to 32): a bend over every flight, one along every landing, the swing
// round its foot, one on both sides of the first and the last flight, and one up from its last step. What a pull makes of
// the stair is stairShape's; this places the arrows, shows the stair as it will be and commits it on release.
import { useState } from 'react'
import { STAIR_CLIMB_MIN, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { bottomOf, stairRise, useLevelPlace } from '../../core/levels'
import { stairPlan, stairPoint, type StairFlight, type StairLocal } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Side, Stair, Vec2 } from '../../core/types'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import { METRE_STEPS, type Point3 } from '../../scene/arrowMath'
import { useHandleCrowd } from '../../scene/handleCrowd'
import { PlanHandle } from '../../scene/PlanHandle'
import { commonReach, tidied } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
import { useUI } from '../../core/ui'
import { flightWays } from './fit'
import { endStairDrag, heldStairs, previewStair, useStairDrag } from './stairDrag'
import { editStairClimb, editStairSide, saveShaped } from './stairEdit'
import { AT_ONCE, BEND_STEPS_MIN, bending, clashOf, climbed, climbing, highestClimb, shapeWords, sliding, swinging, widening, type Shaped, type StairEnd } from './stairShape'

/** Rule 32: which stays where two come too close; the climb goes first. */
const RANK = { climb: 0, width: 1, bend: 2, landing: 3, swing: 4 }
/** Rule 32: at least 44 px across, an arrow being 40 px long */
const CATCH = 1.1
/** how high over the steps and over a landing their arrows stand, metres */
const OVER_FLIGHT = 0.7
const OVER_LANDING = 0.75
/** the swing lies this far over the floor, and its bow this far in front of the foot on screen */
const OVER_FLOOR = 0.05
const SWING_GAP_PX = 26
const LANDING_STEPS = { min: -99, max: 99, step: 1, fineStep: 1 }

const run = ({ risers, going }: StairFlight) => (risers - 1) * going
const middleOf = ({ from, to }: { from: StairLocal; to: StairLocal }): StairLocal => ({ f: (from.f + to.f) / 2, s: (from.s + to.s) / 2 })

/** What the arrow at work makes of the stair: made at its first move and kept until it is let go. */
function pullInHand() {
  let held: { name: string; shape: unknown } | null = null
  return {
    of<Shape>(name: string, make: () => Shape): Shape {
      if (held?.name !== name) held = { name, shape: make() }
      return held.shape as Shape
    },
    drop: () => void (held = null),
  }
}

type Pull = (size: number, step: number) => Shaped
const widthOf = ({ width }: Stair) => width

/**
 * Mounted under the select tool only, keyed by stair so a drag never carries over to another. v57 (SPEC v57 rule 26): they stand on the
 * last of the stairs selected and change them all, the width and the climb by as much for each. Where a stair turns and lands is its
 * own shape, so the arrows for that are there for one alone.
 */
export function StairArrows({ stairs }: { stairs: readonly Stair[] }) {
  const stair = stairs[stairs.length - 1]
  const others = stairs.slice(0, -1)
  const alone = others.length === 0
  const ids = stairs.map(({ id }) => id)
  const drag = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag : null))
  const { base, relation } = useLevelPlace(stair.levelId)
  const doc = useHouse((s) => s.doc)
  const crowd = useHandleCrowd()
  const [pull] = useState(pullInHand)
  // Rule 25: with the stair itself: what stands over the active level is not drawn.
  if (relation === 'above') return null

  const now = () => useHouse.getState().doc
  const says = drag?.arrow?.says ?? null
  // v57 (SPEC v57 rule 14): while one is held its number says what the pull makes of the stair, or what stops it.
  const said = { text: (_: number, held: boolean) => (held ? says : null) }
  const show = ({ stair: next, stopped }: Shaped, says: (next: Stair, rise: number) => string, aside?: number, also?: readonly Stair[]) =>
    previewStair(next, stopped ?? says(next, stairRise(useHouse.getState().doc, next)), aside, also)
  /** A pull at a size: the held one goes as far as it can, the others by as much, or none any further and it says why (rule 26). */
  const resize = (name: string, size: (one: Stair) => number, held: () => Pull, along: (one: Stair) => Pull, words: (next: Stair, rise: number) => string) => (asked: number, fine?: true) => {
    const pulls = pull.of(name, () => ({ held: held(), along: others.map(along) }))
    const next = pulls.held(asked, stepOf(fine))
    const by = size(next.stair) - size(stair)
    const rest = others.map((one, i) => pulls.along[i](tidied(size(one) + by), AT_ONCE))
    const stopped = rest.find((one) => one.stopped !== null)?.stopped ?? (alone ? null : clashOf(now(), [...rest.map((one) => one.stair), next.stair]))
    if (stopped) return stopped
    show(next, words, 0, rest.map((one) => one.stair))
  }
  const rise = (one: Stair) => stairRise(doc, one)
  const widths = { ...commonReach(stairs.map(({ width }) => ({ value: width, min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX }))), ...METRE_STEPS }
  const widthNumber = (end: StairEnd, side: Side) => ({
    ...said,
    word: 'Width',
    rule: { min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX, step: METRE_STEPS.fineStep },
    several: !alone,
    onType: (wide: number) => editStairSide(ids, end, side, wide),
  })
  const pullWidth = (name: string, end: StairEnd, side: Side) => {
    const pulled = (one: Stair) => widening(now(), one, end, side)
    return resize(name, widthOf, () => pulled(stair), pulled, widthWords)
  }
  const end = (kept: boolean) => {
    const last = useStairDrag.getState().drag
    pull.drop()
    endStairDrag(false)
    if (kept) saveShaped(...heldStairs(last))
  }
  const common = { crowd, catchSize: CATCH }
  const arrow = { ...common, format: sizeText, onEnd: (value: number | null) => end(value !== null) }
  /** A typed one goes where a pull to there would; where that is stopped on the way nothing changes, and it says why. */
  const typed = ({ stair: next, stopped }: Shaped) => (stopped ? useUI.getState().toast(stopped) : saveShaped(next))

  // Every arrow stands on the stair as it is saved but the one that is held, which goes with the stair it is shaping; a
  // stair dragged by its body takes them all along.
  const shown = drag?.stair ?? stair
  const saved = drag?.arrow ? stair : shown
  const place = (of: Stair) => {
    const plan = stairPlan(of, stairRise(doc, of))
    const bottom = base + bottomOf(of)
    const at = (p: StairLocal, y: number): Point3 => ({ ...stairPoint(of, p), y: bottom + y })
    const onFlight = (flight: StairFlight, far: number, right = 0): StairLocal => ({
      f: flight.at.f + flight.along.f * far - flight.along.s * right,
      s: flight.at.s + flight.along.s * far + flight.along.f * right,
    })
    return { of, plan, rise: stairRise(doc, of), at, onFlight }
  }
  const still = place(saved)
  const moving = shown === saved ? still : place(shown)
  const { plan } = still
  const { flights, landings, spiral } = plan

  const bend = (flight: StairFlight, i: number) => {
    if (flight.risers < BEND_STEPS_MIN) return null
    const name = `bend:${i}`
    const { along, right } = flightWays(saved, flight)
    // While held the cube goes sideways with the pointer; the others are out of sight then.
    const over = still.at(still.onFlight(flight, run(flight) / 2, drag?.arrow?.aside), (flight.bottom + flight.top) / 2 + OVER_FLIGHT)
    return (
      <PlanHandle
        key={name}
        {...common}
        name={name}
        shape="bend"
        rank={RANK.bend}
        at={over}
        along={along}
        says={says}
        onPull={(by) => {
          const side = by.x * right.x + by.z * right.z
          show(pull.of(name, () => bending(now(), stair, i))(side), shapeWords, side)
        }}
        onEnd={end}
        label="Bend stair"
      />
    )
  }

  const slide = (i: number) => {
    const name = `landing:${i}`
    const landing = moving.plan.landings[i] ?? landings[i]
    // Its line is the slope of the flight above it: the head stays, so that is the way a landing goes.
    const over = flights[i + 1]
    const { along } = flightWays(saved, over)
    const riser = (over.top - over.bottom) / over.risers
    return (
      <ArrowHandle
        key={name}
        {...arrow}
        name={name}
        shape="double"
        rank={RANK.landing}
        at={moving.at(middleOf(landing), landing.top + OVER_LANDING)}
        direction={{ x: along.x * over.going, y: riser, z: along.z * over.going }}
        value={0}
        valueAt={(far) => far / Math.hypot(over.going, riser)}
        rule={LANDING_STEPS}
        // How many steps there are up to it.
        number={{
          ...said,
          word: 'Up to the landing',
          of: (steps) => flights[i].risers + steps,
          to: (steps) => steps - flights[i].risers,
          format: (steps) => `${steps} steps`,
          onType: (steps) => typed(sliding(now(), stair, i)(steps - flights[i].risers)),
        }}
        onDrag={(steps) => show(pull.of(name, () => sliding(now(), stair, i))(steps), shapeWords)}
        label="Move landing"
      />
    )
  }

  const width = (end: StairEnd, side: Side) => {
    const name = end === 'foot' ? side : `head-${side}`
    const flight = moving.plan.flights[end === 'foot' ? 0 : moving.plan.flights.length - 1]
    const { right } = flightWays(shown, flight)
    const sign = side === 'right' ? 1 : -1
    return (
      <ArrowHandle
        key={name}
        {...arrow}
        name={name}
        rank={RANK.width}
        at={moving.at(moving.onFlight(flight, run(flight) / 2, (sign * shown.width) / 2), (flight.bottom + flight.top) / 2)}
        direction={{ x: right.x * sign, y: 0, z: right.z * sign }}
        value={stair.width}
        // At the head both sides move, each by half of what the width gains, and the arrow stays under the pointer.
        valueAt={end === 'head' ? (far, start) => start + 2 * far : undefined}
        rule={widths}
        number={widthNumber(end, side)}
        onDrag={pullWidth(name, end, side)}
        label={end === 'foot' ? `Change stair ${side} side` : `Change stair ${side} side at the top`}
      />
    )
  }

  /** A spiral's one, at the outer edge of its first step. */
  const outer = (radius: number) => {
    const { along } = flightWays(shown, { along: { f: 1, s: 0 } })
    return (
      <ArrowHandle
        key="outer"
        {...arrow}
        name="outer"
        rank={RANK.width}
        at={moving.at({ f: radius, s: 0 }, moving.plan.rise)}
        direction={{ ...along, y: 0 }}
        value={stair.width}
        rule={widths}
        number={widthNumber('foot', 'right')}
        onDrag={pullWidth('outer', 'foot', 'right')}
        label="Change stair width"
      />
    )
  }

  const last = moving.plan.flights.at(-1)
  const arrival = moving.plan.arrival.map(([from, to]) => middleOf({ from, to }))
  const head = last ? moving.onFlight(last, run(last)) : arrival[Math.floor(arrival.length / 2)]
  return (
    <>
      {alone && landings.length > 0 ? (
        <PlanHandle
          {...common}
          name="swing"
          shape="swing"
          rank={RANK.swing}
          at={moving.at({ f: 0, s: 0 }, OVER_FLOOR)}
          along={flightWays(shown, { along: { f: 1, s: 0 } }).along}
          gapPx={SWING_GAP_PX}
          says={says}
          onPull={(by: Vec2) => {
            const swing = pull.of('swing', () => swinging(now(), stair))
            show(swing({ x: stair.at.x + by.x, z: stair.at.z + by.z }), shapeWords)
          }}
          onEnd={end}
          label="Swing first flight"
        />
      ) : null}
      {alone ? landings.map((_, i) => slide(i)) : null}
      {alone ? flights.map(bend) : null}
      {spiral ? outer((moving.plan.spiral ?? spiral).radius) : [width('foot', 'right'), width('foot', 'left')]}
      {landings.length > 0 ? [width('head', 'right'), width('head', 'left')] : null}
      <ArrowHandle
        {...arrow}
        name="climb"
        rank={RANK.climb}
        at={moving.at(head, moving.rise)}
        direction={{ x: 0, y: 1, z: 0 }}
        gapPx={HANDLE_GAP_PX}
        value={still.rise}
        rule={{ ...commonReach(stairs.map((one) => ({ value: rise(one), min: STAIR_CLIMB_MIN, max: highestClimb(doc, one) }))), ...METRE_STEPS }}
        number={{
          ...said,
          word: 'Height',
          rule: { min: STAIR_CLIMB_MIN, max: highestClimb(doc, stair), step: METRE_STEPS.fineStep },
          several: !alone,
          onType: (climb) => editStairClimb(ids, climb),
        }}
        onDrag={resize('climb', rise, () => climbing(now(), stair), (one) => (climb) => climbed(now(), one, climb), climbWords)}
        label="Change stair climb"
      />
    </>
  )
}

const stepOf = (fine?: true) => (fine ? METRE_STEPS.fineStep : METRE_STEPS.step)
const widthWords = ({ width }: Stair) => `${width.toFixed(2)} m wide`
const climbWords = (_: Stair, rise: number) => `${rise.toFixed(2)} m high`
