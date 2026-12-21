// The roof tool's options card: mode, style and the settings for new roofs.
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { isRectangle } from './geometry'
import { useRoofDraft, type RoofMode } from './roofDraft'
import type { FieldKey } from './fields'
import { RoofFields } from './RoofFields'
import { shownOverhang, useToolChoices } from './toolChoices'
import { ROOF_STYLE_CHOICES } from './styleChoices'
import { StyleLabel } from './styleIcons'
import { FLAT_ROOFS_ONLY } from '../floors/smoothEdit'
import { commitLinked, wholeLevelRoofs } from './roomRoofs'
import { toolChoices } from './toolChoices'
import './roofs.css'

function chooseMode(mode: RoofMode): void {
  // Pressing the mode already on keeps the half-drawn outline.
  if (useRoofDraft.getState().mode === mode) return
  useRoofDraft.getState().setMode(mode)
  // A drawn outline has straight edges only, so it can never be a cone.
  if (mode === 'points' && useUI.getState().roofStyle === 'cone') useUI.getState().setRoofStyle('flat')
}

/** v49 (round 2 Q4, round 3 Q1): every room of the level not yet roofed, one roof a group, each linked; or why none. */
function roofWholeLevel(): void {
  const made = wholeLevelRoofs(useHouse.getState().doc, toolChoices())
  if (typeof made === 'string') useUI.getState().toast(made)
  else commitLinked('Roof whole level', made)
}

function setSetting(key: FieldKey, value: number): void {
  const ui = useUI.getState()
  if (key === 'pitchDeg') ui.setRoofPitchDeg(value)
  else if (key === 'pitchDegB') ui.setRoofPitchDegB(value)
  else ui.setRoofSettings({ [key]: value })
}

export function RoofOptions() {
  const choices = useToolChoices()
  const mode = useRoofDraft((s) => s.mode)
  const nodes = useRoofDraft((s) => s.nodes)
  const { style } = choices
  const smooth = useUI((s) => s.roofDrawSmooth)
  // A drawn gable (and a shed or butterfly, v15) needs its four points to be a rectangle: more points, or four that
  // are not, rule it out. In Room mode the room under the pointer decides, with a red preview.
  const gableBlocked = mode === 'points' && (nodes.length > 4 || (nodes.length === 4 && !isRectangle(nodes)))
  const coneBlocked = mode === 'points'
  const blocked = (choice: (typeof ROOF_STYLE_CHOICES)[number]['style']): string | undefined =>
    choice === 'cone' && coneBlocked
      ? 'needs a round room: use Room mode'
      : (choice === 'gable' || choice === 'shed' || choice === 'butterfly') && gableBlocked
        ? 'needs 4 points in a rectangle'
        : undefined

  return (
    <>
      <OptionGroup label="Mode">
        <OptionButton selected={mode === 'points'} onClick={() => chooseMode('points')}>
          Points
        </OptionButton>
        <OptionButton selected={mode === 'room'} onClick={() => chooseMode('room')}>
          Room
        </OptionButton>
      </OptionGroup>
      <OptionGroup label="Style">
        {ROOF_STYLE_CHOICES.map(({ style: choice, label }) => (
          <OptionButton
            key={choice}
            selected={style === choice}
            disabled={blocked(choice) !== undefined}
            title={blocked(choice)}
            onClick={() => useUI.getState().setRoofStyle(choice)}
          >
            <StyleLabel style={choice} label={label} />
          </OptionButton>
        ))}
      </OptionGroup>
      {mode === 'room' ? (
        <OptionGroup label="Rooms">
          <OptionButton selected={false} onClick={roofWholeLevel}>
            Whole level
          </OptionButton>
        </OptionGroup>
      ) : null}
      {/* v46 (SPEC v46 rule 16): every point drawn Smooth; a flat roof's only. */}
      {mode === 'points' ? (
        <OptionGroup label="Points">
          <OptionButton selected={!smooth || style !== 'flat'} onClick={() => useUI.getState().setRoofDrawSmooth(false)}>
            Sharp
          </OptionButton>
          <OptionButton
            selected={smooth && style === 'flat'}
            disabled={style !== 'flat'}
            title={style === 'flat' ? undefined : FLAT_ROOFS_ONLY}
            onClick={() => useUI.getState().setRoofDrawSmooth(true)}
          >
            Smooth
          </OptionButton>
        </OptionGroup>
      ) : null}
      <RoofFields
        style={style}
        values={{
          overhang: shownOverhang(choices),
          baseOffset: choices.baseOffset,
          slabThickness: choices.slabThickness,
          pitchDeg: choices.pitchDeg,
          pitchDegB: choices.pitchDegB,
        }}
        onChange={setSetting}
      />
      {style === 'gable' || style === 'butterfly' ? <p className="roof-hint">R turns the ridge</p> : null}
      {style === 'shed' ? <p className="roof-hint">The high side is edge 1; change it on the roof's card</p> : null}
      <p>
        {mode === 'room'
          ? 'Click inside a closed room, or a floor no room holds, to roof it. The roof follows its walls.'
          : 'Click to set points. Enter closes the shape.'}
      </p>
    </>
  )
}
