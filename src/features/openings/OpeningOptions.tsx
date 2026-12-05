// The two opening cards: what the tool places next, and the selected opening itself.
import { OPENING_PRESETS } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { editOpening, editPlacingSpec, placedOf } from './edit'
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

export function SelectedOpeningOptions() {
  const id = useUI((s) => (s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  if (!opening) return null
  return (
    <SpecControls
      spec={placedOf(opening).spec}
      onPreset={(preset) => editOpening(opening.id, structuredClone(OPENING_PRESETS[preset]))}
      onChange={(spec) => editOpening(opening.id, spec)}
    />
  )
}
