// The roof tool's options card: mode, style and the settings for new roofs.
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { isRectangle } from './geometry'
import { useRoofDraft, type RoofMode } from './roofDraft'
import { RoofSlider } from './RoofSlider'
import { slidersFor, type SettingKey } from './sliders'
import { useToolChoices } from './toolChoices'
import './roofs.css'

function chooseMode(mode: RoofMode): void {
  // Pressing the mode already on keeps the half-drawn outline.
  if (useRoofDraft.getState().mode === mode) return
  useRoofDraft.getState().setMode(mode)
  // A drawn outline has straight edges only, so it can never be a cone.
  if (mode === 'points' && useUI.getState().roofStyle === 'cone') useUI.getState().setRoofStyle('flat')
}

function setSetting(key: SettingKey, value: number): void {
  const ui = useUI.getState()
  if (key === 'pitchDeg') ui.setRoofPitchDeg(value)
  else ui.setRoofSettings({ [key]: value })
}

export function RoofOptions() {
  const choices = useToolChoices()
  const mode = useRoofDraft((s) => s.mode)
  const nodes = useRoofDraft((s) => s.nodes)
  const { style } = choices
  // A drawn gable needs its four points to be a rectangle: more points, or four that are
  // not, rule it out. In Room mode the room under the pointer decides, with a red preview.
  const gableBlocked = mode === 'points' && (nodes.length > 4 || (nodes.length === 4 && !isRectangle(nodes)))
  const coneBlocked = mode === 'points'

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
        <OptionButton selected={style === 'flat'} onClick={() => useUI.getState().setRoofStyle('flat')}>
          Flat
        </OptionButton>
        <OptionButton
          selected={style === 'gable'}
          disabled={gableBlocked}
          title={gableBlocked ? 'needs 4 points in a rectangle' : undefined}
          onClick={() => useUI.getState().setRoofStyle('gable')}
        >
          Gable
        </OptionButton>
        <OptionButton
          selected={style === 'cone'}
          disabled={coneBlocked}
          title={coneBlocked ? 'needs a round room: use Room mode' : undefined}
          onClick={() => useUI.getState().setRoofStyle('cone')}
        >
          Cone
        </OptionButton>
      </OptionGroup>
      {slidersFor(style).map(({ key, ...slider }) => (
        <RoofSlider key={key} {...slider} value={choices[key]} onChange={(value) => setSetting(key, value)} />
      ))}
      {style === 'gable' ? <p className="roof-hint">R turns the ridge</p> : null}
      <p>
        {mode === 'room' ? 'Click inside a closed room to roof it.' : 'Click to set points. Enter closes the shape.'}
      </p>
    </>
  )
}
