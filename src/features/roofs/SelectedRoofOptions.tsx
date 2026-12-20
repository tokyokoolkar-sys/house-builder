// The selected roof's card: its style and settings. A button press or a value typed into a field
// is one commit, like an arrow dragged and let go.
import { roofEndsPart, roofSlopesPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { commitRoof, restyled } from './edit'
import { fieldsFor, withField, type FieldKey } from './fields'
import { useRoofDraft, selectedEdgeOf } from './roofDraft'
import { styleFits } from './roofGeometry'
import { RoofFields } from './RoofFields'
import { RailingOnFreeEdges } from '../railings/RailingOnFreeEdges'
import { DormerOptions } from './DormerOptions'
import { SmoothPointsRow } from '../floors/SmoothPointsRow'
import { SmoothBlendRow } from '../floors/SmoothBlendRow'
import { MansardOptions } from './MansardOptions'
import { RoofCeilingOptions } from './RoofCeilingOptions'
import { HighSide } from './HighSide'
import { ROOF_STYLE_CHOICES } from './styleChoices'
import { StyleLabel } from './styleIcons'
import './roofs.css'

/** Slopes always; ends only where a roof has them (a cone and a hip have none). */
function finishParts(roof: RoofShape): PickerPart[] {
  const parts: PickerPart[] = [{ key: 'slopes', label: 'Slopes', part: roofSlopesPart(roof.id, roof.style) }]
  if (roof.style !== 'cone' && roof.style !== 'hip' && roof.style !== 'mansard') parts.push({ key: 'ends', label: 'Ends', part: roofEndsPart(roof.id) })
  return parts
}

function Card({ roof }: { roof: RoofShape }) {
  // While an arrow is dragged the fields show its value too.
  const shown = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : roof))
  const edge = useRoofDraft((s) => selectedEdgeOf(roof, s.selectedEdge))
  const editing = useEditing()
  const change = (key: FieldKey, value: number) => {
    const label = fieldsFor(roof.style).find((field) => field.key === key)!.label.toLowerCase()
    commitRoof(`Change roof ${label}`, roof, withField(roof, key, value, edge))
  }

  return (
    <>
      <OptionGroup label="Style">
        {ROOF_STYLE_CHOICES.map(({ style, label, needs }) => {
          const fits = styleFits(style, roof.nodes, roof.bulges)
          return (
            <OptionButton
              key={style}
              selected={roof.style === style}
              disabled={!fits}
              title={fits ? undefined : needs}
              onClick={() => commitRoof('Change roof style', roof, restyled(roof, style))}
            >
              <StyleLabel style={style} label={label} />
            </OptionButton>
          )
        })}
      </OptionGroup>
      {roof.style === 'shed' ? <HighSide roof={roof} /> : null}
      <RoofFields
        style={roof.style}
        values={{
          overhang: shown.overhangs[edge] ?? 0,
          baseOffset: shown.baseOffset,
          slabThickness: shown.slabThickness,
          pitchDeg: shown.pitchDeg,
          pitchDegB: shown.pitchDegB,
        }}
        // A cone's overhang is every edge's, so no edge is named.
        edge={roof.style === 'cone' || roof.nodes.length < 2 ? undefined : edge}
        onChange={change}
      />
      <p>
        {editing
          ? 'Drag the dots to reshape the roof. Double-click an edge dot to straighten it.'
          : 'Drag the arrows to size the roof. Tab reshapes it point by point.'}
      </p>
      <SmoothPointsRow kind="roof" id={roof.id} />
      <SmoothBlendRow kind="roof" id={roof.id} />
      <FinishPicker key={roof.id} parts={finishParts(roof)} />
      {/* v15: a flat roof's free edges take a railing; a pitched roof has no edge to stand on. */}
      {roof.style === 'flat' ? <RailingOnFreeEdges kind="roof" id={roof.id} /> : null}
      {/* v17: the ceiling and beams, the mansard's break and the dormers (SPEC v17 rules 5–12). */}
      <RoofCeilingOptions roof={roof} />
      <MansardOptions roof={roof} />
      <DormerOptions roof={roof} />
    </>
  )
}

export function SelectedRoofOptions() {
  const selectedId = useUI((s) => (s.selection?.kind === 'roof' ? s.selection.id : null))
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  return roof ? <Card key={roof.id} roof={roof} /> : null
}
