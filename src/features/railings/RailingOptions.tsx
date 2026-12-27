// The railing cards (SPEC v15 rule 8): the tool's card sets the next railing; a selected railing's card edits it, one
// commit per change.
import { RAILING_MIN } from '../../core/constants'
import { railingToolPart, railingToolRailPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RailingKind } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { kindOfLook } from './railingLook'
import { pickedLook, useRailingMode, useRailingSettings, stepRailingHeight } from './railingSettings'
import { editRailing, editRailingGlass } from './railingEdit'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { railingMax } from './railingKinds'
import { FacadeHintLines, FacadePicker, PatternCard } from '../facade/card/PatternCard'
import { screenHost } from '../facade/card/patternHost'
import { FollowsGroup } from '../follow/FollowRows'
import { useCardId, useFollowerOf } from '../follow/useFollower'

const KINDS: { kind: RailingKind; label: string }[] = [
  { kind: 'bars', label: 'Bars' },
  { kind: 'glass', label: 'Glass' },
  { kind: 'solid', label: 'Solid' },
  // v19: the fences (SPEC v19 rule 7), each with its own geometry (railingGeometry fenceBoxes), up to 1.8 m.
  { kind: 'picket', label: 'Picket' },
  { kind: 'slatted', label: 'Slatted' },
  { kind: 'panel', label: 'Panel' },
  { kind: 'wire', label: 'Wire' },
  // v36 (SPEC v36 rule 14): the freestanding screen, up to 6 m, carrying one pattern.
  { kind: 'screen', label: 'Screen' },
]

const formatHeight = (height: number) => `${height.toFixed(2)} m`

function KindField({ value, onChange }: { value: RailingKind; onChange: (kind: RailingKind) => void }) {
  return (
    <OptionGroup label="Kind">
      {KINDS.map(({ kind, label }) => (
        <OptionButton key={kind} selected={value === kind} onClick={() => onChange(kind)}>
          {label}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

function HeightField({ value, kind, onChange }: { value: number; kind: RailingKind; onChange: (height: number) => void }) {
  return (
    <OptionGroup label="Height">
      <NumberField
        label="Height"
        value={value}
        rule={{ min: RAILING_MIN, max: railingMax(kind), step: 0.05 }}
        format={formatHeight}
        onCommit={(next) => onChange(next)}
        onStep={(direction) => onChange(stepRailingHeight(value, direction, kind))}
      />
    </OptionGroup>
  )
}

/** The tool's card: the kind and height of the next railing. */
export function RailingOptions() {
  const { look, height } = useRailingSettings()
  const kind = kindOfLook(look)
  const mode = useRailingMode((s) => s.mode)
  return (
    <>
      {/* v42 (SPEC v42 R6): Edge puts a railing along a whole edge with one click, and it follows that edge. */}
      <OptionGroup label="Mode">
        <OptionButton selected={mode === 'points'} onClick={() => useRailingMode.setState({ mode: 'points' })}>
          Points
        </OptionButton>
        <OptionButton selected={mode === 'edge'} onClick={() => useRailingMode.setState({ mode: 'edge' })}>
          Edge
        </OptionButton>
      </OptionGroup>
      <KindField value={kind} onChange={(next) => useRailingSettings.setState(pickedLook({ look, height }, `plain-${next}`))} />
      <HeightField value={height} kind={kind} onChange={(next) => useRailingSettings.setState({ height: next })} />
      <p className="column-hint">
        {mode === 'edge'
          ? 'Click an edge of a floor, platform or flat roof: the railing runs all along it and follows it.'
          : 'Click points along an edge; double-click or Enter to finish.'}
      </p>
    </>
  )
}

/** v36 (SPEC v36 rule 14): a screen's pattern, with the wall's own pattern card; it has no posts, rails or glass to finish. */
function ScreenControls({ id, pattern }: { id: string; pattern: boolean }) {
  const host = screenHost(id)
  return (
    <>
      <FacadePicker host={host} label="Pattern" />
      <FacadeHintLines host={host} />
      {pattern ? <PatternCard host={host} /> : null}
    </>
  )
}

/** The card of a selected railing. */
export function SelectedRailingOptions() {
  const id = useCardId('railing')
  const railing = useHouse((s) => (id ? s.doc.railings[id] : undefined))
  // v48 (SPEC v48 rules 5, 19): a following screen's kind and height are its source's.
  const linked = useFollowerOf('railing', id) !== undefined
  if (!railing) return null
  if (railing.kind === 'screen') {
    return (
      <>
        <FollowsGroup kind="railing" id={railing.id} />
        {linked ? null : (
          <>
            <KindField value={railing.kind} onChange={(kind) => editRailing(railing.id, { kind })} />
            <HeightField value={railing.height} kind={railing.kind} onChange={(height) => editRailing(railing.id, { height })} />
          </>
        )}
        <ScreenControls key={'screen:' + railing.id} id={railing.id} pattern={railing.facade?.kind === 'pattern'} />
      </>
    )
  }
  return (
    <>
      <KindField value={railing.kind} onChange={(kind) => editRailing(railing.id, { kind })} />
      <HeightField value={railing.height} kind={railing.kind} onChange={(height) => editRailing(railing.id, { height })} />
      {railing.kind === 'glass' ? (
        <GlassControls key={'glass:' + railing.id} glass={glassOfItem(railing)} onChange={(glass) => editRailingGlass(railing.id, glass)} />
      ) : null}
      <FinishPicker
        key={'finish:' + railing.id}
        parts={
          // v55 (SPEC v55 rule 15): a styled railing has two colours, Plain its one.
          railing.style
            ? [
                { key: 'railing', label: 'Frame', part: railingToolPart(railing.id) },
                { key: 'rail', label: 'Handrail', part: railingToolRailPart(railing.id) },
              ]
            : [{ key: 'railing', label: 'Railing', part: railingToolPart(railing.id) }]
        }
      />
    </>
  )
}
