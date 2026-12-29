// Focus blur: on or off, and how strong (SPEC v8.1 Q1). B still toggles.
import { BLUR_MAX, BLUR_MIN, BLUR_STEP } from '../core/constants'
import { useUI } from '../core/ui'
import { SwitchRow } from './TopPanel'

export function BlurRows() {
  const on = useUI((s) => s.focusBlur)
  const strength = useUI((s) => s.blurStrength)
  return (
    <>
      <SwitchRow label="Blur" on={on} set={(next) => next !== on && useUI.getState().toggleFocusBlur()} title="What is far from the middle is blurred (B)" />
      <label className="top-slide">
        <span>Strength</span>
        <input
          type="range"
          aria-label="Strength"
          min={BLUR_MIN}
          max={BLUR_MAX}
          step={BLUR_STEP}
          value={strength}
          onChange={(event) => useUI.getState().setBlurStrength(Number(event.target.value))}
        />
        <output>{strength.toFixed(1)}</output>
      </label>
    </>
  )
}
