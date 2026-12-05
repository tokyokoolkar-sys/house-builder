// One roof setting as a labelled slider.
import { OptionGroup } from '../../hud/controls'

export interface SliderSpec {
  label: string
  min: number
  max: number
  step: number
  /** how the value reads beside the slider and to screen readers */
  format: (value: number) => string
}

interface RoofSliderProps extends SliderSpec {
  value: number
  /** every step while sliding */
  onChange: (value: number) => void
  /** the slider was let go: pointer up, or a key released */
  onRelease?: () => void
  /** the browser took the pointer away */
  onCancel?: () => void
}

export function RoofSlider({ label, min, max, step, format, value, onChange, onRelease, onCancel }: RoofSliderProps) {
  return (
    <OptionGroup label={label}>
      <div className="roof-slider">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          aria-valuetext={format(value)}
          onChange={(event) => onChange(Number(event.target.value))}
          // On the window: a drag let go off the track must still end the slide.
          onPointerDown={() => onRelease && window.addEventListener('pointerup', onRelease, { once: true })}
          onKeyUp={onRelease}
          onBlur={onRelease}
          onPointerCancel={onCancel}
        />
        <output>{format(value)}</output>
      </div>
    </OptionGroup>
  )
}
