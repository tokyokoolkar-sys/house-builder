// v57 (SPEC v57 rules 19 and 25): More of a repeat (SPEC v12 rule 3), or of several: its directions, spacings and counts, a grid, Edit
// original and Break apart. One commit per change.
import { REPEAT_COUNT_MAX } from '../../core/constants'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Repeat, Step3 } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { breakApart, editOriginal, editRepeat } from '../repeat/actions'
import { countLimit, SPACING_MAX, SPACING_MIN, stepLength } from '../repeat/caps'
import { acrossFor, ALONG_WALL, directionOf, DIRECTIONS, stepOf } from '../repeat/directions'
import { canGoUp, isOpeningRepeat } from '../repeat/members'
import { formatMetres } from '../walls/label'
import { everyOf, type Which } from './kinds/record'

const SPACING_RULE = { min: SPACING_MIN, max: SPACING_MAX, step: 0.01 }
const COUNT_RULE = { min: 1, max: REPEAT_COUNT_MAX, step: 1 }

type StepName = 'along' | 'across'

const spacingOf = (step: Step3) => Math.round(stepLength(step) * 100) / 100
const wayOf = (repeat: Repeat, which: StepName) => directionOf(repeat[which]!, isOpeningRepeat(repeat))

/** One direction's three lines: which way, how far apart, how many. All of them have it. */
function StepFields({ repeats, which }: { repeats: readonly Repeat[]; which: StepName }) {
  const ids = repeats.map(({ id }) => id)
  const direction = shared(repeats, (one) => wayOf(one, which))
  const spacing = shared(repeats, (one) => spacingOf(one[which]!))
  const count = shared(repeats, (one) => (which === 'along' ? one.count : one.acrossCount) ?? 1)
  // A lone door or window goes along its wall, and shares no way with the rest.
  const alongWall = repeats.map(isOpeningRepeat)
  const choices = alongWall.every(Boolean) ? [ALONG_WALL] : alongWall.some(Boolean) ? [] : DIRECTIONS.filter((one) => one.id !== 'up' || repeats.every(canGoUp))
  const labels = which === 'along' ? ['Direction', 'Spacing', 'Count'] : ['Second direction', 'Second spacing', 'Second count']
  return (
    <>
      {choices.length > 0 ? (
        <OptionGroup label={labels[0]}>
          {choices.map(({ id, label }) => (
            <OptionButton key={id} selected={!direction.mixed && direction.value === id} onClick={() => editRepeat(ids, (own) => ({ [which]: stepOf(id, spacingOf(own[which]!)) }))}>
              {label}
            </OptionButton>
          ))}
        </OptionGroup>
      ) : null}
      <OptionGroup label={labels[1]}>
        <NumberField
          label={labels[1]}
          value={spacing.value}
          mixed={spacing.mixed}
          rule={SPACING_RULE}
          format={formatMetres}
          onCommit={(metres) => editRepeat(ids, (own) => ({ [which]: stepOf(wayOf(own, which), metres) }))}
        />
      </OptionGroup>
      <OptionGroup label={labels[2]}>
        <NumberField
          label={labels[2]}
          value={count.value}
          mixed={count.mixed}
          rule={COUNT_RULE}
          format={(n) => String(n)}
          onCommit={(n) => editRepeat(ids, { [which === 'along' ? 'count' : 'acrossCount']: n })}
        />
      </OptionGroup>
    </>
  )
}

/** How many copies show, the original included; and the caps' word when there can be no more. */
function Summary({ repeat }: { repeat: Repeat }) {
  const max = useHouse((s) => countLimit(s.doc, repeat, 'count').max)
  const total = repeat.count * (repeat.across ? (repeat.acrossCount ?? 1) : 1)
  return (
    <p className="bar-said">
      {total === 1 ? 'Only the original shows' : `${total} in all, the original included`}
      {repeat.count >= max && max < REPEAT_COUNT_MAX ? ' · at the most this house allows' : ''}
    </p>
  )
}

export function RepeatMore(which: Which) {
  const stored = useHouse((s) => s.doc.repeats)
  const repeats = everyOf(which).flatMap((id) => stored[id] ?? [])
  if (repeats.length === 0) return null
  const ids = repeats.map(({ id }) => id)
  const grid = shared(repeats, (one) => one.across !== undefined)
  const setGrid = (on: boolean) =>
    editRepeat(ids, (own) => (on === (own.across !== undefined) ? {} : { across: on ? stepOf(acrossFor(wayOf(own, 'along')), stepLength(own.along)) : null }))
  return (
    <>
      <StepFields repeats={repeats} which="along" />
      {repeats.some(isOpeningRepeat) ? null : (
        <OptionGroup label="Grid">
          {[false, true].map((on) => (
            <OptionButton key={String(on)} selected={!grid.mixed && grid.value === on} onClick={() => setGrid(on)}>
              {on ? 'On' : 'Off'}
            </OptionButton>
          ))}
        </OptionGroup>
      )}
      {grid.value && !grid.mixed ? <StepFields repeats={repeats} which="across" /> : null}
      {repeats.length === 1 ? <Summary repeat={repeats[0]} /> : null}
      <div className="option-row">
        <button type="button" className="option-button" title="Select the originals, to edit them" onClick={() => editOriginal(ids)}>
          Edit original
        </button>
        <button type="button" className="option-button" title="Make every copy an object of its own" onClick={() => void breakApart(ids)}>
          Break apart
        </button>
      </div>
    </>
  )
}
