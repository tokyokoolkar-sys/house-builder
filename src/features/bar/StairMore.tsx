// v55 (SPEC v55 rule 45): what More has of a stair: its numbers, its railing upstairs and what is worth a warning.
import { STAIR_CLIMB_MIN, STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_TREAD, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { stairRise } from '../../core/levels'
import { stairRisers } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { stairEndWarnings } from '../stairs/stairClearance'
import { editStairClimb, editStairGoing, editStairTurn, editStairWidth, setStairRailing } from '../stairs/stairEdit'
import { stairWidthWarning, stepStairWidth } from '../stairs/stairRules'
import { highestClimb } from '../stairs/stairShape'

/** v25 (SPEC V23): with less step depth than this it is fine for a loft and tight for a home. */
const STEEP_GOING = 0.25
export const STAIR_STEEP = 'Steep: fine for a loft, tight for a home'

const metres = (value: number) => `${value.toFixed(2)} m`

function Warning({ children }: { children: string }) {
  return (
    <p className="bar-problem" role="alert">
      {children}
    </p>
  )
}

export function StairMore({ id }: { id: Id }) {
  const doc = useHouse((s) => s.doc)
  const stair = Object.hasOwn(doc.stairs, id) ? doc.stairs[id] : undefined
  if (!stair) return null
  const climb = stairRise(doc, stair)
  const going = stair.going ?? STAIR_TREAD
  const steps = stairRisers(climb, going)
  // v25 (SPEC V14 and V15): what is too tight at the foot and at the top.
  const warnings = [stairWidthWarning(stair.width), stair.kind !== 'spiral' && going < STEEP_GOING - 1e-9 ? STAIR_STEEP : null, ...stairEndWarnings(doc, stair)]
  return (
    <>
      {/* Over the numbers: the card stands on its lower edge, so a warning that comes or goes under them would move the + that is being pressed. A full card keeps room for one (bar.css). */}
      <div className="bar-warnings">{warnings.map((warning) => (warning ? <Warning key={warning}>{warning}</Warning> : null))}</div>
      <OptionGroup label="Width">
        <NumberField
          label="Width"
          value={stair.width}
          rule={{ min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX, step: STAIR_WIDTH_STEP }}
          format={metres}
          onCommit={(width) => editStairWidth(id, width)}
          onStep={(direction) => editStairWidth(id, stepStairWidth(stair.width, direction))}
        />
      </OptionGroup>
      <OptionGroup label="Climb">
        {/* Up to the floor above (v14 rule 22); on the top level the spec's 4 m, but never less than the stair has now. */}
        <NumberField label="Climb" value={climb} rule={{ min: STAIR_CLIMB_MIN, max: Math.max(STAIR_CLIMB_MIN, highestClimb(doc, stair)), step: 0.05 }} format={metres} onCommit={(next) => editStairClimb(id, next)} />
      </OptionGroup>
      {/* A spiral has a step depth of its own, and a turn that no landing of it says. */}
      {stair.kind === 'spiral' ? (
        <OptionGroup label="Turns">
          {(['left', 'right'] as const).map((turn) => (
            <OptionButton key={turn} selected={(stair.turn ?? 'left') === turn} onClick={() => editStairTurn(id, turn)}>
              {turn === 'left' ? 'Left' : 'Right'}
            </OptionButton>
          ))}
        </OptionGroup>
      ) : (
        <OptionGroup label="Step depth">
          <NumberField
            label="Step depth"
            value={Math.round(going * 100)}
            rule={{ min: Math.round(STAIR_GOING_MIN * 100), max: Math.round(STAIR_GOING_MAX * 100), step: 1 }}
            format={(value) => `${value} cm`}
            onCommit={(value) => editStairGoing(id, value / 100)}
          />
          <span>{`${steps} steps of ${((climb / steps) * 100).toFixed(1)} cm`}</span>
        </OptionGroup>
      )}
      <OptionGroup label="Railing upstairs">
        {[true, false].map((on) => (
          <OptionButton key={String(on)} selected={(stair.railing ?? false) === on} onClick={() => setStairRailing(id, on)}>
            {on ? 'On' : 'Off'}
          </OptionButton>
        ))}
      </OptionGroup>
    </>
  )
}
