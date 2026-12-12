// The card of a selected repeat (SPEC v12 rule 3): its directions, spacings and counts, a grid switch, Edit original
// and Break apart. The card row above it holds Delete. One commit per change.
import { useMemo } from 'react'
import { REPEAT_COUNT_MAX } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id, Repeat, Step3 } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { formatMetres } from '../walls/label'
import { breakApart, editOriginal, editRepeat } from './actions'
import { countLimit, SPACING_MAX, SPACING_MIN, stepLength } from './caps'
import { acrossFor, ALONG_WALL, directionOf, DIRECTIONS, stepOf, type DirectionId } from './directions'
import { missedCopies } from './expand'
import { canGoUp, isOpeningRepeat } from './members'

const SPACING_RULE = { min: SPACING_MIN, max: SPACING_MAX, step: 0.01 }
const COUNT_RULE = { min: 1, max: REPEAT_COUNT_MAX, step: 1 }

/** One direction's three fields: which way, how far apart, how many. */
function StepFields({ repeat, which }: { repeat: Repeat; which: 'along' | 'across' }) {
  const step = (which === 'along' ? repeat.along : repeat.across) as Step3
  const count = (which === 'along' ? repeat.count : repeat.acrossCount) ?? 1
  const countKey = which === 'along' ? 'count' : 'acrossCount'
  const alongWall = isOpeningRepeat(repeat)
  const direction = directionOf(step, alongWall)
  const spacing = Math.round(stepLength(step) * 100) / 100
  const choices = alongWall ? [ALONG_WALL] : DIRECTIONS.filter((one) => one.id !== 'up' || canGoUp(repeat))
  const labels = which === 'along' ? ['Direction', 'Spacing', 'Count'] : ['Second direction', 'Second spacing', 'Second count']
  const set = (id: DirectionId, metres: number) => editRepeat(repeat.id, { [which]: stepOf(id, metres) })
  return (
    <>
      <OptionGroup label={labels[0]}>
        {choices.map((one) => (
          <OptionButton key={one.id} selected={direction === one.id} onClick={() => set(one.id, spacing)}>
            {one.label}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label={labels[1]}>
        <NumberField
          label={labels[1]}
          value={spacing}
          rule={SPACING_RULE}
          format={formatMetres}
          onCommit={(metres) => set(direction, metres)}
        />
      </OptionGroup>
      <OptionGroup label={labels[2]}>
        <NumberField
          label={labels[2]}
          value={count}
          rule={COUNT_RULE}
          format={(n) => String(n)}
          onCommit={(n) => editRepeat(repeat.id, { [countKey]: n })}
        />
      </OptionGroup>
    </>
  )
}

/** How many copies show, the members included; and the caps' word when the count stands at one. */
function Summary({ repeat }: { repeat: Repeat }) {
  const doc = useHouse((s) => s.doc)
  const missed = useMemo(() => missedCopies(houseView(doc), repeat.id), [doc, repeat.id])
  const total = repeat.count * (repeat.across ? (repeat.acrossCount ?? 1) : 1)
  const { max } = countLimit(doc, repeat, 'count')
  return (
    <>
      <p className="repeat-hint">
        {total === 1 ? 'Only the original shows' : `${total} in all, the original included`}
        {repeat.count >= max && max < REPEAT_COUNT_MAX ? ' · at the most this house allows' : ''}
      </p>
      {missed > 0 ? (
        <p className="repeat-hint" role="status">
          {isOpeningRepeat(repeat)
            ? missed === 1
              ? "1 copy didn't fit on its wall"
              : `${missed} copies didn't fit on their wall`
            : missed === 1
              ? "1 copy didn't fit under the ceiling"
              : `${missed} copies didn't fit under the ceiling`}
        </p>
      ) : null}
    </>
  )
}

/** The card of a selected repeat. */
export function RepeatOptions() {
  const id = useUI((s) => (s.selection?.kind === 'repeat' ? s.selection.id : undefined))
  const repeat = useHouse((s) => (id ? s.doc.repeats[id] : undefined))
  if (!repeat) return null
  const grid = repeat.across !== undefined
  const toggleGrid = (repeatId: Id) =>
    editRepeat(repeatId, grid ? { across: null } : { across: stepOf(acrossFor(directionOf(repeat.along, false)), stepLength(repeat.along)) })
  return (
    <>
      <StepFields repeat={repeat} which="along" />
      {isOpeningRepeat(repeat) ? null : (
        <label>
          <input type="checkbox" checked={grid} onChange={() => toggleGrid(repeat.id)} /> Grid
        </label>
      )}
      {grid ? <StepFields repeat={repeat} which="across" /> : null}
      <Summary repeat={repeat} />
      <div className="option-row">
        <button type="button" className="option-button" title="Select the originals, to edit them" onClick={() => editOriginal(repeat.id)}>
          Edit original
        </button>
        <button type="button" className="option-button" title="Make every copy an object of its own" onClick={() => void breakApart(repeat.id)}>
          Break apart
        </button>
      </div>
    </>
  )
}
