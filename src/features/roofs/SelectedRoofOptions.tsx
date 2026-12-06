// The selected roof's card: its style and settings. A button press is one commit,
// and so is a slider, when it is let go.
import { useEffect } from 'react'
import { roofEndsPart, roofSlopesPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RoofShape, RoofStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { commitRoof, restyled } from './edit'
import { useRoofDraft } from './roofDraft'
import { styleFits } from './roofGeometry'
import { RoofSlider } from './RoofSlider'
import { slidersFor, type SettingKey } from './sliders'
import './roofs.css'

const STYLES: { style: RoofStyle; label: string; needs?: string }[] = [
  { style: 'flat', label: 'Flat' },
  { style: 'gable', label: 'Gable', needs: 'needs 4 straight edges in a rectangle' },
  { style: 'cone', label: 'Cone', needs: 'needs a round outline' },
]

/** Shows the slider's value on the roof; nothing is committed yet. */
function preview(roof: RoofShape, key: SettingKey, value: number): void {
  const { edit, setEdit } = useRoofDraft.getState()
  const from = edit?.handle === null && edit.from.id === roof.id ? edit.from : roof
  setEdit({ from, roof: { ...from, [key]: value }, handle: null })
}

/** Ends a slide: commits it, or with `apply` false drops it. */
function release(label: string, apply: boolean): void {
  const { edit, setEdit } = useRoofDraft.getState()
  // A handle drag ends itself.
  if (!edit || edit.handle !== null) return
  setEdit(null)
  if (apply) commitRoof(label, edit.from, edit.roof)
}

/** Slopes always; ends only where a roof has them (a cone has none). */
function finishParts(roof: RoofShape): PickerPart[] {
  const parts: PickerPart[] = [{ key: 'slopes', label: 'Slopes', part: roofSlopesPart(roof.id, roof.style) }]
  if (roof.style !== 'cone') parts.push({ key: 'ends', label: 'Ends', part: roofEndsPart(roof.id) })
  return parts
}

function Card({ roof }: { roof: RoofShape }) {
  const shown = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : roof))
  // A slide cut short by a deselection or a tool switch commits nothing.
  useEffect(() => () => release('', false), [])

  return (
    <>
      <OptionGroup label="Style">
        {STYLES.map(({ style, label, needs }) => {
          const fits = styleFits(style, roof.nodes, roof.bulges)
          return (
            <OptionButton
              key={style}
              selected={roof.style === style}
              disabled={!fits}
              title={fits ? undefined : needs}
              onClick={() => commitRoof('Change roof style', roof, restyled(roof, style))}
            >
              {label}
            </OptionButton>
          )
        })}
      </OptionGroup>
      {slidersFor(roof.style).map(({ key, ...slider }) => (
        <RoofSlider
          key={key}
          {...slider}
          value={shown[key]}
          onChange={(value) => preview(roof, key, value)}
          onRelease={() => release(`Change roof ${slider.label.toLowerCase()}`, true)}
          onCancel={() => release('', false)}
        />
      ))}
      <p>Drag the dots to reshape the roof. Double-click an edge dot to straighten it.</p>
      <FinishPicker key={roof.id} parts={finishParts(roof)} />
    </>
  )
}

export function SelectedRoofOptions() {
  const selectedId = useUI((s) => (s.selection?.kind === 'roof' ? s.selection.id : null))
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  return roof ? <Card key={roof.id} roof={roof} /> : null
}
