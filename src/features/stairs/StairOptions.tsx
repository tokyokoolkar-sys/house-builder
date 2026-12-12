// The stair cards: the tool's card sets the next stair's shape and width; a selected stair's card edits that stair.
import { STAIR_CLIMB_MIN, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN, STAIR_WIDTH_STEP } from '../../core/constants'
import { stairPart } from '../../core/finishEdit'
import { bottomOf, levelAbove, stairClimb, stairRise, useActiveLevel } from '../../core/levels'
import { stairKind, stairSplit, stairSplitRange } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Side, Stair, StairKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { editStairClimb, editStairKind, editStairSplit, editStairTurn, editStairWidth, setStairHandrail, setStairRailing } from './stairEdit'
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

interface ShapeFieldsProps {
  kind: StairKind
  turn: Side
  /** the risers before the landing, as the stair has it now */
  split: number
  /** the level height it climbs, which sets the range of "Landing after" */
  climb: number
  onKind: (kind: StairKind) => void
  onTurn: (turn: Side) => void
  onSplit: (split: number) => void
}

/** Shape, then Turn for all but a straight stair, then "Landing after" for an L or U. */
function ShapeFields({ kind, turn, split, climb, onKind, onTurn, onSplit }: ShapeFieldsProps) {
  const range = stairSplitRange(climb)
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
        onKind={(kind) => useStairSettings.setState({ kind })}
        onTurn={(turn) => useStairSettings.setState({ turn })}
        onSplit={(split) => useStairSettings.setState({ split })}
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
  if (!stair) return null
  // A stair saved before v12 has no railing until switched on here.
  const railing = stair.railing ?? false
  return (
    <>
      <ShapeFields
        kind={stairKind(stair)}
        turn={stair.turn ?? 'left'}
        split={stairSplit(stair, climb)}
        climb={climb}
        onKind={(kind) => editStairKind(stair.id, kind)}
        onTurn={(turn) => editStairTurn(stair.id, turn)}
        onSplit={(split) => editStairSplit(stair.id, split)}
      />
      {/* Up to the floor above (v14 rule 22); on the top level, the spec's 4 m, but never less than the stair has now. */}
      <ClimbField climb={climb} max={hasAbove ? room : Math.max(CLIMB_WITHOUT_LEVEL_ABOVE, climb)} onCommit={(next) => editStairClimb(stair.id, next)} />
      <WidthField width={stair.width} onChange={(next) => editStairWidth(stair.id, next)} />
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
      <FinishPicker key={stair.id} parts={[{ key: 'stair', label: 'Stair', part: stairPart(stair.id) }]} />
    </>
  )
}
