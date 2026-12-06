// The two opening cards: what the tool places next, and the selected opening itself.
import { OPENING_PRESETS } from '../../core/constants'
import { openingFramePart, openingLeafPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { editOpening, editPlacingSpec, placedOf } from './edit'
import { overLimitText } from './limit'
import { SpecControls } from './SpecControls'

export function OpeningOptions() {
  const spec = useUI((s) => s.openingSpec)
  const setPreset = useUI((s) => s.setOpeningPreset)
  return (
    <>
      <SpecControls spec={spec} onPreset={setPreset} onChange={editPlacingSpec} />
      <p className="opening-hint">Hover a wall to preview. R flips it.</p>
    </>
  )
}

/** A door has a leaf and a frame, a window only a frame, and a bare hole nothing to finish. */
function OpeningFinishes({ opening }: { opening: Opening }) {
  if (opening.fill === 'none') return null
  const frame: PickerPart = { key: 'frame', label: 'Frame', part: openingFramePart(opening.id) }
  const isDoor = opening.fill === 'door' || opening.fill === 'doubleDoor'
  const parts = isDoor ? [{ key: 'door', label: 'Door', part: openingLeafPart(opening.id) }, frame] : [frame]
  return <FinishPicker key={opening.id} parts={parts} />
}

export function SelectedOpeningOptions() {
  const id = useUI((s) => (s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  const warning = useHouse((s) => (opening ? overLimitText(s.doc, opening) : null))
  if (!opening) return null
  return (
    <>
      {warning ? (
        <p className="opening-warning" role="alert">
          {warning}
        </p>
      ) : null}
      <SpecControls
        spec={placedOf(opening).spec}
        onPreset={(preset) => editOpening(opening.id, structuredClone(OPENING_PRESETS[preset]))}
        onChange={(spec) => editOpening(opening.id, spec)}
      />
      <OpeningFinishes opening={opening} />
    </>
  )
}
