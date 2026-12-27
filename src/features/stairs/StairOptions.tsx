// The stair cards: the tool's card sets the next stair's shape and width; a selected stair's card edits that stair.
import { STAIR_CLIMB_MIN, STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_TREAD, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { stairFramePart, stairPart } from '../../core/finishEdit'
import { bottomOf, levelAbove, stairClimb, stairRise, useActiveLevel } from '../../core/levels'
import { stairBends, stairKind, stairRisers, stairSplit, stairSplitRange } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Side, Stair, StairKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { stairStyleOf } from '../stairStyles/layout'
import { stairEndWarnings } from './stairClearance'
import { editStairClimb, editStairGoing, editStairKind, editStairSplit, editStairTurn, editStairWidth, setStairHandrail, setStairRailing } from './stairEdit'
import { stairWidthWarning, stepStairWidth } from './stairRules'
import { useStairSettings } from './stairSettings'
import './stairs.css'

const HANDRAIL_CHOICES: { value: NonNullable<Stair['handrail']> | 'none'; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both' },
]

const STAIR_SHAPES: readonly { kind: StairKind; label: string }[] = [
  { kind: 'straight', label: 'Straight' },
  { kind: 'l', label: 'L' },
  { kind: 'u', label: 'U' },
  { kind: 'spiral', label: 'Spiral' },
]

function WidthField({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const warning = stairWidthWarning(width)
  return (
    <>
      <OptionGroup label="Width">
        <NumberField
          label="Width"
          value={width}
          rule={{ min: STAIR_WIDTH_MIN, max: STAIR_WIDTH_MAX, step: STAIR_WIDTH_STEP }}
          format={(value) => `${value.toFixed(2)} m`}
          onCommit={onChange}
          onStep={(direction) => onChange(stepStairWidth(width, direction))}
        />
      </OptionGroup>
      {warning ? (
        <p className="stair-warning" role="alert">
          {warning}
        </p>
      ) : null}
    </>
  )
}

/** v25 (SPEC V23): a steeper going than this is fine for a loft and tight for a home. */
const STAIR_STEEP_GOING = 0.25
export const STAIR_STEEP = 'Steep: fine for a loft, tight for a home'

interface ShapeFieldsProps {
  kind: StairKind
  turn: Side
  /** the risers before the landing, as the stair has it now */
  split: number
  /** the level height it climbs, which sets the range of "Landing after" */
  climb: number
  /** the going the stair takes, in metres (STAIR_TREAD when none is set) */
  going: number
  onKind: (kind: StairKind) => void
  onTurn: (turn: Side) => void
  onSplit: (split: number) => void
  onGoing: (going: number) => void
}

/**
 * v25 (SPEC V23): the Going in cm, with the steps it makes at this climb, and a warning under 25 cm. Hidden for a spiral,
 * which ignores it.
 */
function GoingFields({ climb, going, onCommit }: { climb: number; going: number; onCommit: (going: number) => void }) {
  const risers = stairRisers(climb, going)
  return (
    <>
      <OptionGroup label="Going">
        <NumberField
          label="Going"
          value={Math.round(going * 100)}
          rule={{ min: Math.round(STAIR_GOING_MIN * 100), max: Math.round(STAIR_GOING_MAX * 100), step: 1 }}
          format={(value) => `${value} cm`}
          onCommit={(value) => onCommit(value / 100)}
        />
        {risers > 0 ? <span>{`${risers} steps of ${((climb / risers) * 100).toFixed(1)} cm`}</span> : null}
      </OptionGroup>
      {going < STAIR_STEEP_GOING - 1e-9 ? (
        <p className="stair-warning" role="alert">
          {STAIR_STEEP}
        </p>
      ) : null}
    </>
  )
}

/** Shape, then Turn for all but a straight stair, then "Landing after" for an L or U, then Going for all but a spiral. */
function ShapeFields({ kind, turn, split, climb, going, onKind, onTurn, onSplit, onGoing }: ShapeFieldsProps) {
  const range = stairSplitRange(climb, going)
  return (
    <>
      <OptionGroup label="Shape">
        {STAIR_SHAPES.map((shape) => (
          <OptionButton key={shape.kind} selected={kind === shape.kind} onClick={() => onKind(shape.kind)}>
            {shape.label}
          </OptionButton>
        ))}
      </OptionGroup>
      {kind === 'straight' ? null : (
        <OptionGroup label="Turn">
          <OptionButton selected={turn === 'left'} onClick={() => onTurn('left')}>
            Left
          </OptionButton>
          <OptionButton selected={turn === 'right'} onClick={() => onTurn('right')}>
            Right
          </OptionButton>
        </OptionGroup>
      )}
      {kind === 'l' || kind === 'u' ? (
        <OptionGroup label="Landing after">
          <NumberField
            label="Landing after"
            value={split}
            rule={{ min: range.min, max: range.max, step: 1 }}
            format={(value) => `${value} steps`}
            onCommit={onSplit}
          />
        </OptionGroup>
      ) : null}
      {kind === 'spiral' ? null : <GoingFields climb={climb} going={going} onCommit={onGoing} />}
    </>
  )
}

/** The tool's card: the shape and width of the next stair placed. */
export function StairOptions() {
  const settings = useStairSettings()
  const climb = useActiveLevel().climb
  return (
    <>
      <ShapeFields
        kind={settings.kind}
        turn={settings.turn}
        split={stairSplit(settings, climb)}
        climb={climb}
        going={settings.going ?? STAIR_TREAD}
        onKind={(kind) => useStairSettings.setState({ kind })}
        onTurn={(turn) => useStairSettings.setState({ turn })}
        onSplit={(split) => useStairSettings.setState({ split })}
        onGoing={(going) => useStairSettings.setState({ going })}
      />
      <WidthField width={settings.width} onChange={(next) => useStairSettings.setState({ width: next })} />
      <p className="stair-hint">Click the foot, then the way it climbs. Esc starts over.</p>
    </>
  )
}

/** v13: the card's Climb, in metres from the stair's bottom, up to the floor above it. */
function ClimbField({ climb, max, onCommit }: { climb: number; max: number; onCommit: (climb: number) => void }) {
  return (
    <OptionGroup label="Climb">
      <NumberField
        label="Climb"
        value={climb}
        rule={{ min: STAIR_CLIMB_MIN, max: Math.max(STAIR_CLIMB_MIN, max), step: 0.05 }}
        format={(value) => `${value.toFixed(2)} m`}
        onCommit={onCommit}
      />
    </OptionGroup>
  )
}

/** v14 rule 22: the Climb maximum of a stair on the top level, where no floor stops it (the spec's 4 m). */
const CLIMB_WITHOUT_LEVEL_ABOVE = 4

/** The card of a selected stair. */
export function SelectedStairOptions() {
  const id = useUI((s) => (s.selection?.kind === 'stair' ? s.selection.id : undefined))
  const stair = useHouse((s) => (id ? s.doc.stairs[id] : undefined))
  const climb = useHouse((s) => (stair ? stairRise(s.doc, stair) : 0))
  const room = useHouse((s) => (stair ? stairClimb(s.doc, stair.levelId) - bottomOf(stair) : 0))
  const hasAbove = useHouse((s) => (stair ? levelAbove(s.doc, stair.levelId) !== null : false))
  const doc = useHouse((s) => s.doc)
  if (!stair) return null
  // v25 (SPEC V14-V15): what is too tight at the foot and the top, listed under the width.
  const endWarnings = stairEndWarnings(doc, stair)
  // A stair saved before v12 has no railing until switched on here.
  const railing = stair.railing ?? false
  // v55: Turn and "Landing after" are the first landing's, whichever way the stair is stored.
  const [bend] = stairBends(stair, climb)
  return (
    <>
      <ShapeFields
        kind={stairKind(stair)}
        turn={bend?.turn ?? stair.turn ?? 'left'}
        split={bend?.steps ?? stairSplit(stair, climb)}
        climb={climb}
        going={stair.going ?? STAIR_TREAD}
        onKind={(kind) => editStairKind(stair.id, kind)}
        onTurn={(turn) => editStairTurn(stair.id, turn)}
        onSplit={(split) => editStairSplit(stair.id, split)}
        onGoing={(going) => editStairGoing(stair.id, going)}
      />
      {/* Up to the floor above (v14 rule 22); on the top level, the spec's 4 m, but never less than the stair has now. */}
      <ClimbField climb={climb} max={hasAbove ? room : Math.max(CLIMB_WITHOUT_LEVEL_ABOVE, climb)} onCommit={(next) => editStairClimb(stair.id, next)} />
      <WidthField width={stair.width} onChange={(next) => editStairWidth(stair.id, next)} />
      {endWarnings.map((warning) => (
        <p key={warning} className="stair-warning" role="alert">
          {warning}
        </p>
      ))}
      <OptionGroup label="Railing">
        <OptionButton selected={railing} onClick={() => setStairRailing(stair.id, true)}>
          On
        </OptionButton>
        <OptionButton selected={!railing} onClick={() => setStairRailing(stair.id, false)}>
          Off
        </OptionButton>
      </OptionGroup>
      {/* v15 rule 10: the handrail, seen climbing; none, left, right or both. */}
      <OptionGroup label="Handrail">
        {HANDRAIL_CHOICES.map(({ value, label }) => (
          <OptionButton key={value} selected={(stair.handrail ?? 'none') === value} onClick={() => setStairHandrail(stair.id, value)}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      <FinishPicker
        key={stair.id}
        parts={
          // v55 (SPEC v55 rule 15): a styled stair has two colours, Plain its one.
          stairStyleOf(stair)
            ? [
                { key: 'stair', label: 'Steps and handrail', part: stairPart(stair.id) },
                { key: 'frame', label: 'Frame', part: stairFramePart(stair.id) },
              ]
            : [{ key: 'stair', label: 'Stair', part: stairPart(stair.id) }]
        }
      />
    </>
  )
}
