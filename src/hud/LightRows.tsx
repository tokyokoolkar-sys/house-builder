// The sun, the site and the light (SPEC v21 21c, v51): only the New look draws them, and Plan has a light of its own, so elsewhere they are off.
import { useAtmosphere, useAtmosphereStore } from '../core/atmosphere'
import { useBounce, useBounceStore } from '../core/bounce'
import { LATITUDE_MAX } from '../core/constants'
import { useLook } from '../core/look'
import type { Mood } from '../core/moods'
import { useHouse } from '../core/store'
import { commitSite, DAYS_IN_YEAR, dayLabel, HOUR_STEP, hourLabel, useSunSettings, type SiteField } from '../core/sunSettings'
import { useTracedGlass, useTracedGlassStore } from '../core/tracedGlass'
import { useUI } from '../core/ui'
import { rendererChoice } from '../scene/renderer'
import { OptionButton } from './controls'
import { SwitchRow } from './TopPanel'

/** One of the site's numbers: typed freely, committed (clamped, one "Site" step) on blur or Enter; Escape puts it back. */
function SiteInput({ field, label, min, max }: { field: SiteField; label: string; min?: number; max?: number }) {
  const value = useHouse((s) => s.doc.site[field])
  const held = () => String(useHouse.getState().doc.site[field])
  const settle = (input: HTMLInputElement) => {
    commitSite(field, input.value.trim() === '' ? Number.NaN : Number(input.value))
    // What the doc holds now: the clamped (or wrapped) value, or the old one when the text was not a number.
    input.value = held()
  }
  // North has no range to stop the arrow keys at: they wrap past 359 and below 0, so the step is taken here.
  const stepWrapped = (input: HTMLInputElement, step: number) => {
    const current = Number(input.value)
    commitSite(field, (Number.isFinite(current) ? current : useHouse.getState().doc.site[field]) + step)
    input.value = held()
  }
  return (
    <label className="top-slide">
      <span>{label}</span>
      <input
        key={value}
        type="number"
        aria-label={label}
        min={min}
        max={max}
        defaultValue={value}
        onBlur={(event) => settle(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') settle(event.currentTarget)
          else if (event.key === 'Escape') {
            event.currentTarget.value = held()
            event.currentTarget.blur()
          } else if (field === 'north' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault()
            stepWrapped(event.currentTarget, event.key === 'ArrowUp' ? 1 : -1)
          }
        }}
      />
    </label>
  )
}

const MOODS: readonly { mood: Mood; label: string }[] = [
  { mood: 'noon', label: 'Noon' },
  { mood: 'golden', label: 'Golden hour' },
]

/** v51 (SPEC v51 rules 4 and 5): the light moods, one press each. Overcast is weather: pressed again, it clears. */
function MoodRow() {
  const picked = useSunSettings((s) => s.mood)
  const overcast = useSunSettings((s) => s.weather === 'overcast')
  const { pickMood, setWeather } = useSunSettings.getState()
  return (
    <div className="option-row top-moods" role="group" aria-label="Light mood">
      {MOODS.map(({ mood, label }) => (
        <OptionButton key={mood} selected={picked === mood} onClick={() => pickMood(mood)}>
          {label}
        </OptionButton>
      ))}
      <OptionButton selected={overcast} onClick={() => setWeather(overcast ? 'clear' : 'overcast')}>
        Overcast
      </OptionButton>
      <OptionButton selected={picked === 'night'} onClick={() => pickMood('night')}>
        Night
      </OptionButton>
    </div>
  )
}

/**
 * v35's traced glass (SPEC v35 rule 1), on top of Bounced light and so WebGPU only: greyed while Bounced light is Off,
 * when it cannot act, and the stored choice is kept for Bounced light On again.
 */
export function TracedGlassRow() {
  const tracedGlass = useTracedGlass()
  const needs = useBounce() === 'off'
  const { setTracedGlass } = useTracedGlassStore.getState()
  return <SwitchRow label="Traced glass" note={needs ? 'Needs Bounced light' : undefined} on={tracedGlass === 'on'} disabled={needs} title={needs ? 'Needs Bounced light' : undefined} set={(on) => setTracedGlass(on ? 'on' : 'off')} />
}

export function LightRows() {
  const drawn = useLook() === 'new'
  const plan = useUI((s) => s.cameraMode === 'plan')
  const hour = useSunSettings((s) => s.hour)
  const day = useSunSettings((s) => s.day)
  const atmosphere = useAtmosphere()
  const bounce = useBounce()
  return (
    <fieldset className="top-light" disabled={!drawn}>
      {drawn ? null : <p>{plan ? 'Plan has its own light. These are for the other views.' : 'The Classic look has one light. These are for the New look.'}</p>}
      <MoodRow />
      <label className="top-slide">
        <span>Time</span>
        <input type="range" aria-label="Time of day" min={0} max={24} step={HOUR_STEP} value={hour} onChange={(event) => useSunSettings.getState().setHour(Number(event.target.value))} />
        <output>{hourLabel(hour)}</output>
      </label>
      <label className="top-slide">
        <span>Day</span>
        <input type="range" aria-label="Day of the year" min={1} max={DAYS_IN_YEAR} step={1} value={day} onChange={(event) => useSunSettings.getState().setDay(Number(event.target.value))} />
        <output>{dayLabel(day)}</output>
      </label>
      <SiteInput field="latitude" label="Latitude" min={-LATITUDE_MAX} max={LATITUDE_MAX} />
      <SiteInput field="north" label="North" />
      {/* v51 (SPEC v51 rule 11): the glow, the haze and the sun rays, together. */}
      <SwitchRow label="Atmosphere" on={atmosphere === 'on'} set={(on) => useAtmosphereStore.getState().setAtmosphere(on ? 'on' : 'off')} />
      {/* v29's bounced light (DDGI) and what stands on it, which only WebGPU draws. */}
      {rendererChoice() === 'webgpu' ? (
        <>
          <SwitchRow label="Bounced light" on={bounce === 'on'} set={(on) => useBounceStore.getState().setBounce(on ? 'on' : 'off')} />
          <TracedGlassRow />
        </>
      ) : null}
    </fieldset>
  )
}
