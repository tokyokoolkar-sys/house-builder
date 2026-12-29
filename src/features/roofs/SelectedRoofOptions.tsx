// The selected roof's card: its style and settings. A button press or a value typed into a field
// is one commit, like an arrow dragged and let go.
import { roofEndsPart, roofSlopesPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RoofShape, RoofStyle } from '../../core/types'
import { useEditing } from '../../core/ui'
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
import { FollowedBy, FollowRow, FollowsGroup } from '../follow/FollowRows'
import { useCardId, useFollowerOf } from '../follow/useFollower'
import { setFollow } from '../follow/followEdit'
import { commitLinked, followRoomFor } from './roomRoofs'
import { useMemo } from 'react'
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
  // v48 (SPEC v48 rules 5, 16): a canopy's shape, style, overhang and height are its wall's.
  const follower = useFollowerOf('roof', roof.id)
  const linked = follower !== undefined
  const styled = follower?.pair === 'wall-roof'
  // v48 (rule 17): a roof over a floor keeps the style chosen, drawn while it fits; the press sets that choice.
  const chosen = follower?.pair === 'floor-roof' ? (follower.style ?? 'flat') : null
  // v49 (round 2 Q1): so does a roof over a room, which keeps an overhang per edge as well.
  const roomChosen = follower?.pair === 'room-roof' ? (follower.style ?? 'flat') : null
  const pickStyle = (style: RoofStyle) => {
    if (follower?.pair === 'floor-roof' || follower?.pair === 'room-roof') setFollow(follower.id, 'Change roof style', { style: style === 'flat' ? undefined : style })
    else commitRoof('Change roof style', roof, restyled(roof, style))
  }
  const change = (key: FieldKey, value: number) => {
    const label = fieldsFor(roof.style).find((field) => field.key === key)!.label.toLowerCase()
    commitRoof(`Change roof ${label}`, roof, withField(roof, key, value, edge))
  }

  return (
    <>
      <FollowsGroup kind="roof" id={roof.id} />
      {styled ? null : (
      <OptionGroup label="Style">
        {ROOF_STYLE_CHOICES.map(({ style, label, needs }) => {
          const fits = styleFits(style, roof.nodes, roof.bulges)
          return (
            <OptionButton
              key={style}
              selected={(chosen ?? roomChosen ?? roof.style) === style}
              disabled={!fits}
              title={fits ? undefined : needs}
              onClick={() => pickStyle(style)}
            >
              <StyleLabel style={style} label={label} />
            </OptionButton>
          )
        })}
      </OptionGroup>
      )}
      {roof.style === 'shed' && !styled ? <HighSide roof={roof} /> : null}
      <RoofFields
        style={roof.style}
        values={{
          overhang: shown.overhangs[edge] ?? 0,
          baseOffset: shown.baseOffset,
          slabThickness: shown.slabThickness,
          pitchDeg: shown.pitchDeg,
          pitchDegB: shown.pitchDegB,
        }}
        // A cone's overhang is every edge's, so no edge is named; so is a roof over a floor's (v48 rule 17).
        edge={roof.style === 'cone' || roof.nodes.length < 2 || chosen !== null ? undefined : edge}
        onChange={change}
        omit={styled ? ['overhang', 'baseOffset'] : []}
      />
      {linked ? null : (
        <>
          <p>
            {editing
              ? 'Drag the dots to reshape the roof. Double-click an edge dot to straighten it.'
              : 'Drag the arrows to size the roof. Tab reshapes it point by point.'}
          </p>
          <SmoothPointsRow kind="roof" id={roof.id} />
          <SmoothBlendRow kind="roof" id={roof.id} />
        </>
      )}
      <FinishPicker key={roof.id} parts={finishParts(roof)} />
      {/* v15: a flat roof's free edges take a railing; a pitched roof has no edge to stand on. */}
      {roof.style === 'flat' ? <RailingOnFreeEdges kind="roof" ids={[roof.id]} /> : null}
      {/* v17: the ceiling and beams, the mansard's break and the dormers (SPEC v17 rules 5–12). */}
      <RoofCeilingOptions roof={roof} />
      <MansardOptions roof={roof} />
      <DormerOptions roof={roof} />
      {linked ? null : <FollowRoom roof={roof} />}
      <FollowRow kind="roof" id={roof.id} />
      <FollowedBy id={roof.id} />
    </>
  )
}

/**
 * v49 (round 2 Q2): a roof sitting exactly on a room may follow it, offered only where following leaves the roof as it
 * is. Worked out again when the house changes, not every frame.
 */
function FollowRoom({ roof }: { roof: RoofShape }) {
  const doc = useHouse((s) => s.doc)
  const offer = useMemo(() => followRoomFor(doc, roof), [doc, roof])
  if (!offer) return null
  return (
    <OptionGroup label="Room">
      <OptionButton selected={false} onClick={() => commitLinked('Follow: Room', offer)}>
        Follow room
      </OptionButton>
    </OptionGroup>
  )
}

export function SelectedRoofOptions() {
  const selectedId = useCardId('roof')
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  return roof ? <Card key={roof.id} roof={roof} /> : null
}
