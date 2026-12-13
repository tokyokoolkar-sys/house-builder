// The railing cards (SPEC v15 rule 8): the tool's card sets the next railing; a selected railing's card edits it, one
// commit per change.
import { RAILING_MIN } from '../../core/constants'
import { railingPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RailingKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { clampRailingHeight, useRailingSettings, stepRailingHeight } from './railingSettings'
import { editRailing, editRailingGlass } from './railingEdit'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { railingMax } from './railingKinds'

const KINDS: { kind: RailingKind; label: string }[] = [
  { kind: 'bars', label: 'Bars' },
  { kind: 'glass', label: 'Glass' },
  { kind: 'solid', label: 'Solid' },
  // v19: the fences (SPEC v19 rule 7), each with its own geometry (railingGeometry fenceBoxes), up to 1.8 m.
  { kind: 'picket', label: 'Picket' },
  { kind: 'slatted', label: 'Slatted' },
  { kind: 'panel', label: 'Panel' },
  { kind: 'wire', label: 'Wire' },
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
  const { kind, height } = useRailingSettings()
  return (
    <>
      <KindField value={kind} onChange={(next) => useRailingSettings.setState({ kind: next, height: clampRailingHeight(height, next) })} />
      <HeightField value={height} kind={kind} onChange={(next) => useRailingSettings.setState({ height: next })} />
      <p className="column-hint">Click points along an edge; double-click or Enter to finish.</p>
    </>
  )
}

/** The card of a selected railing. */
export function SelectedRailingOptions() {
  const id = useUI((s) => (s.selection?.kind === 'railing' ? s.selection.id : undefined))
  const railing = useHouse((s) => (id ? s.doc.railings[id] : undefined))
  if (!railing) return null
  return (
    <>
      <KindField value={railing.kind} onChange={(kind) => editRailing(railing.id, { kind })} />
      <HeightField value={railing.height} kind={railing.kind} onChange={(height) => editRailing(railing.id, { height })} />
      {railing.kind === 'glass' ? (
        <GlassControls key={'glass:' + railing.id} glass={glassOfItem(railing)} onChange={(glass) => editRailingGlass(railing.id, glass)} />
      ) : null}
      <FinishPicker key={'finish:' + railing.id} parts={[{ key: 'railing', label: 'Railing', part: railingPart(railing.id) }]} />
    </>
  )
}
