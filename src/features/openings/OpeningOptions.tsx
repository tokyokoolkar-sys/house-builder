// The two opening cards: what the tool places next, and the selected opening itself.
import { OPENING_PRESETS, STEP_UP } from '../../core/constants'
import { openingFramePart, openingLeafPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { glassFixed } from '../../core/openingShape'
import type { Opening, OpeningDepth, Side } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { opposite, outsideSide } from '../walls/thickness'
import { cornerButtonEnd } from './cornerWindow'
import { chainFitDepth } from './corner'
import { arcOf, bendsWithWall } from '../walls'
import { glassOfItem } from '../glass/glassModel'
import { GlassControls } from '../glass/GlassControls'
import { editOpening, editOpeningGlass, editOpeningGlazing, editPlacingSpec, makeCornerWindow, placedOf, setOpeningDepth } from './edit'
import { holdGlass } from './heldGlass'
import { standingProblem } from './stand'
import { SpecControls } from './SpecControls'
import { GlassUnitControls } from './GlassUnitControls'
import { frameDepth } from './openingModel'

export function OpeningOptions() {
  const spec = useUI((s) => s.openingSpec)
  const setPreset = useUI((s) => s.setOpeningPreset)
  return (
    <>
      {/* A preset picked again is a new window, not the pasted one (SPEC v21 rule U2b). */}
      <SpecControls spec={spec} onPreset={(preset) => (holdGlass(null), setPreset(preset))} onChange={editPlacingSpec} />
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

/**
 * Depth (SPEC v12 rule 12): Outside, Middle or Inside when exactly one side of the wall has a room; Left, Middle or
 * Right otherwise. Outside is the side with no room.
 */
function DepthGroup({ opening, outside }: { opening: Opening; outside: Side | null }) {
  const choices: [string, OpeningDepth][] = outside
    ? [['Outside', outside], ['Middle', 'middle'], ['Inside', opposite(outside)]]
    : [['Left', 'left'], ['Middle', 'middle'], ['Right', 'right']]
  const current = opening.depth ?? 'middle'
  return (
    <OptionGroup label="Depth">
      {choices.map(([label, depth]) => (
        <OptionButton key={label} selected={current === depth} onClick={() => setOpeningDepth(opening.id, depth)}>
          {label}
        </OptionButton>
      ))}
    </OptionGroup>
  )
}

export function SelectedOpeningOptions() {
  const id = useUI((s) => (s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  // v44 (SPEC v44 rule 4): why a later change left it where it may not stand, too tall included.
  const warning = useHouse((s) => (opening ? standingProblem(s.doc, opening) : null))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const outside = useHouse((s) => (wall ? outsideSide(s.doc, wall) : null))
  // v16: rect glass or a bare hole next to a corner end can become a corner window (SPEC v16 rule 11).
  const corner = useHouse((s) => (opening ? cornerButtonEnd(s.doc, opening.id) !== null : false))
  // v34: the depth the glass unit is fitted to: its frame's, or a corner window's shallower half (SPEC v34 rules 4, 10).
  const fitDepth = useHouse((s) => {
    if (!opening || !wall || opening.fill !== 'glass') return null
    // v44: a chain round a room fits every unit to its shallowest frame (SPEC v44 F6).
    return chainFitDepth(s.doc, opening.id) ?? frameDepth(wall, opening)
  })
  if (!opening) return null
  // v34 (SPEC v34 rule 1): an opening bent along a curved wall draws no unit, so its card has no Thickness.
  const bent = wall ? bendsWithWall(opening) && arcOf(wall) !== null : false
  const fixed = glassFixed(opening)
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
      {opening.fill === 'glass' ? (
        <GlassControls key={'glass:' + opening.id} glass={glassOfItem(opening)} onChange={(glass) => editOpeningGlass(opening.id, glass)} />
      ) : null}
      {/* v34 (SPEC v34 rule 8): the glass's thickness, on the opening's card only. */}
      {opening.fill === 'glass' && fitDepth !== null && !bent ? <GlassUnitControls key={'unit:' + opening.id} opening={opening} frameDepth={fitDepth} /> : null}
      {/* v25 (SPEC V9): low glass either slides or is fixed; the card shows which it is. */}
      {opening.fill === 'glass' && opening.sill <= STEP_UP ? (
        <OptionGroup label="Opens">
          <OptionButton selected={!fixed} onClick={() => editOpeningGlazing(opening.id, 'sliding')}>
            Sliding
          </OptionButton>
          <OptionButton selected={fixed} onClick={() => editOpeningGlazing(opening.id, 'fixed')}>
            Fixed
          </OptionButton>
        </OptionGroup>
      ) : null}
      {wall ? <DepthGroup key={'depth:' + opening.id} opening={opening} outside={outside} /> : null}
      {corner ? (
        <OptionGroup label="Corner window">
          <button type="button" className="option-button" onClick={() => makeCornerWindow(opening.id)}>
            Corner
          </button>
        </OptionGroup>
      ) : null}
      <OpeningFinishes opening={opening} />
    </>
  )
}
