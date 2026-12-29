// v55 (SPEC v55 rule 45): what More has of a stair: its numbers, its railing upstairs and what is worth a warning.
import { STAIR_CLIMB_MIN, STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_TREAD, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { shared } from '../../core/editEach'
import { stairRise } from '../../core/levels'
import { stairRisers } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { fieldValue } from '../../hud/fieldValue'
import { stairEndWarnings } from '../stairs/stairClearance'
import { editStairClimb, editStairGoing, editStairTurn, editStairWidth, setStairRailing } from '../stairs/stairEdit'
import { stairWidthWarning, stepStairWidth } from '../stairs/stairRules'
import { highestClimb } from '../stairs/stairShape'
import { everyOf, type Which } from './kinds/record'
import { MIXED } from './mixed'

/** v25 (SPEC V23): with less step depth than this it is fine for a loft and tight for a home. */
const STEEP_GOING = 0.25
export const STAIR_STEEP = 'Steep: fine for a loft, tight for a home'

const metres = (value: number) => `${value.toFixed(2)} m`
const goingOf = (stair: Stair) => stair.going ?? STAIR_TREAD
const climbMax = (doc: HouseDoc, stair: Stair) => Math.max(STAIR_CLIMB_MIN, highestClimb(doc, stair))
const CLIMB = { min: STAIR_CLIMB_MIN, max: Infinity, step: 0.05 }

function Warning({ children }: { children: string }) {
  return (
    <p className="bar-problem" role="alert">
      {children}
    </p>
  )
}

export function StairMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const ids = everyOf(which).filter((id) => Object.hasOwn(doc.stairs, id))
  const stairs = ids.map((id) => doc.stairs[id])
  const stair = stairs.at(-1)
  if (!stair) return null
  const width = shared(stairs, (one) => one.width)
  const climb = shared(stairs, (one) => stairRise(doc, one))
  const going = shared(stairs, goingOf)
  const railing = shared(stairs, (one) => one.railing ?? false)
  const turn = shared(stairs, (one) => one.turn ?? 'left')
  const steps = stairRisers(climb.value, going.value)
  // v25 (SPEC V14 and V15): what is too tight at the foot and at the top.
  const warnings = new Set(stairs.flatMap((one) => [stairWidthWarning(one.width), one.kind !== 'spiral' && goingOf(one) < STEEP_GOING - 1e-9 ? STAIR_STEEP : null, ...stairEndWarnings(doc, one)]))
  return (
    <>
      {/* Over the numbers: the card stands on its lower edge, so a warning that comes or goes under them would move the + that is being pressed. */}
      {[...warnings].map((warning) => (warning ? <Warning key={warning}>{warning}</Warning> : null))}
      <OptionGroup label="Width">
        <NumberField
          label="Width"
          value={width.value}
          mixed={width.mixed}
          rule={{ min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX, step: STAIR_WIDTH_STEP }}
          format={metres}
          onCommit={(next) => editStairWidth(ids, next)}
          onStep={(direction) => editStairWidth(ids, (own) => stepStairWidth(own, direction))}
        />
      </OptionGroup>
      <OptionGroup label="Climb">
        {/* Up to the floor above (v14 rule 22); on the top level the spec's 4 m, but never less than the stair has now. */}
        <NumberField
          label="Climb"
          value={climb.value}
          mixed={climb.mixed}
          rule={{ ...CLIMB, max: Math.max(...stairs.map((one) => climbMax(doc, one))) }}
          format={metres}
          onCommit={(next) => editStairClimb(ids, next)}
          onStep={(direction) => editStairClimb(ids, (own) => fieldValue(String(own + direction * CLIMB.step), CLIMB) ?? own)}
        />
      </OptionGroup>
      {/* A spiral has a step depth of its own, and a turn that no landing of it says. */}
      {stairs.every((one) => one.kind === 'spiral') ? (
        <OptionGroup label="Turns">
          {(['left', 'right'] as const).map((side) => (
            <OptionButton key={side} selected={!turn.mixed && turn.value === side} onClick={() => editStairTurn(ids, side)}>
              {side === 'left' ? 'Left' : 'Right'}
            </OptionButton>
          ))}
          {turn.mixed ? <span>{MIXED}</span> : null}
        </OptionGroup>
      ) : null}
      {stairs.every((one) => one.kind !== 'spiral') ? (
        <OptionGroup label="Step depth">
          <NumberField
            label="Step depth"
            value={Math.round(going.value * 100)}
            mixed={going.mixed}
            rule={{ min: Math.round(STAIR_GOING_MIN * 100), max: Math.round(STAIR_GOING_MAX * 100), step: 1 }}
            format={(value) => `${value} cm`}
            onCommit={(value) => editStairGoing(ids, value / 100)}
            onStep={(direction) => editStairGoing(ids, (own) => own + direction / 100)}
          />
          {going.mixed || climb.mixed ? null : <span>{`${steps} steps of ${((climb.value / steps) * 100).toFixed(1)} cm`}</span>}
        </OptionGroup>
      ) : null}
      <OptionGroup label="Railing upstairs">
        {[true, false].map((on) => (
          <OptionButton key={String(on)} selected={!railing.mixed && railing.value === on} onClick={() => setStairRailing(ids, on)}>
            {on ? 'On' : 'Off'}
          </OptionButton>
        ))}
        {railing.mixed ? <span>{MIXED}</span> : null}
      </OptionGroup>
    </>
  )
}
