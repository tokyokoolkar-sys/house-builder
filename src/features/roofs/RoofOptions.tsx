// The roof tool's options card: style, pitch, and the ridge hint.
import { ROOF_PITCH_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { isRectangle } from './geometry'
import { useRoofDraft } from './roofDraft'
import './roofs.css'

export function RoofOptions() {
  const style = useUI((s) => s.roofStyle)
  const pitch = useUI((s) => s.roofPitchDeg)
  const nodes = useRoofDraft((s) => s.nodes)
  // A gable needs its four points to be a rectangle: more points, or four that are not, rule it out.
  const gableBlocked = nodes.length > 4 || (nodes.length === 4 && !isRectangle(nodes))

  return (
    <>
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
      </OptionGroup>
      <OptionGroup label="Pitch">
        <div className="roof-pitch">
          <input
            type="range"
            min={ROOF_PITCH_MIN}
            max={ROOF_PITCH_MAX}
            step={1}
            value={pitch}
            disabled={style !== 'gable'}
            aria-label="Roof pitch in degrees"
            aria-valuetext={`${pitch} degrees`}
            onChange={(event) => useUI.getState().setRoofPitchDeg(Number(event.target.value))}
          />
          <output>{pitch}°</output>
        </div>
      </OptionGroup>
      <p className="roof-hint">R turns the ridge</p>
      <p>Click to set points. Enter closes the shape.</p>
    </>
  )
}
