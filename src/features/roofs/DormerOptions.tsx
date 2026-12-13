// The dormers' card (SPEC v17 rule 12), pitched roofs only: "Add dormer" arms placing, and the next click on the roof
// puts one there (Escape cancels); then each dormer's sizes, style, pitch and window, and Delete. Every change is one
// commit, refused with a toast when the dormer would not fit.
import { useEffect, type FC } from 'react'
import { DORMER_FRONT_MAX, DORMER_FRONT_MIN, DORMER_WIDTH_MAX, DORMER_WIDTH_MIN, DORMER_PITCH_MIN, ROOF_PITCH_MAX, WINDOW_STYLES } from '../../core/constants'
import type { Dormer, RoofShape } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import type { FieldRule } from '../../hud/fieldValue'
import { DEGREE_STEPS, METRE_STEPS, type ValueRule } from '../../scene/arrowMath'
import { armDormer, commitDormer, deleteDormer, restyleDormer, useDormerPlacing } from './dormerEdit'
import { paneLimits } from '../openings/panesShown'
import { dormerWindowSize, roofFaces } from './dormers'
import { degrees, metres } from './fields'

const WIDTH_RULE: ValueRule = { min: DORMER_WIDTH_MIN, max: DORMER_WIDTH_MAX, ...METRE_STEPS }
const FRONT_RULE: ValueRule = { min: DORMER_FRONT_MIN, max: DORMER_FRONT_MAX, ...METRE_STEPS }
const PITCH_RULE: ValueRule = { min: DORMER_PITCH_MIN, max: ROOF_PITCH_MAX, ...DEGREE_STEPS }
const count = (value: number) => String(value)
const STYLE_LABELS = { gable: 'Gable', shed: 'Shed' } as const
const WINDOW_LABELS = { classic: 'Classic', modern: 'Modern' } as const

function DormerRow({ roof, dormer, index }: { roof: RoofShape; dormer: Dormer; index: number }) {
  const change = (what: string, patch: Partial<Dormer>) => commitDormer(`Change dormer ${what}`, roof, { ...dormer, ...patch })
  // The window's panes stop where they would stop being drawn (SPEC v21 rule P1): the fields offer no more than fit.
  const limits = paneLimits(dormerWindowSize(dormer))
  const acrossRule: FieldRule = { min: 1, max: limits.across, step: 1 }
  const downRule: FieldRule = { min: 1, max: limits.down, step: 1 }
  return (
    <fieldset className="option-group dormer">
      <legend>Dormer {index + 1}</legend>
      <OptionGroup label="Width">
        <NumberField label="Width" value={dormer.width} rule={WIDTH_RULE} format={metres} onCommit={(width) => change('width', { width })} />
      </OptionGroup>
      <OptionGroup label="Front height">
        <NumberField label="Front height" value={dormer.frontHeight} rule={FRONT_RULE} format={metres} onCommit={(frontHeight) => change('front height', { frontHeight })} />
      </OptionGroup>
      <OptionGroup label="Style">
        {(['gable', 'shed'] as const).map((style) => (
          <OptionButton key={style} selected={dormer.style === style} onClick={() => restyleDormer(roof, dormer, style)}>
            {STYLE_LABELS[style]}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Pitch">
        <NumberField label="Dormer pitch" value={dormer.pitchDeg} rule={PITCH_RULE} format={degrees} onCommit={(pitchDeg) => change('pitch', { pitchDeg })} />
      </OptionGroup>
      <OptionGroup label="Window">
        {WINDOW_STYLES.map((windowStyle) => (
          <OptionButton key={windowStyle} selected={dormer.windowStyle === windowStyle} onClick={() => change('window', { windowStyle })}>
            {WINDOW_LABELS[windowStyle]}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Panes">
        <NumberField label="Panes across" value={dormer.panes.across} rule={acrossRule} format={count} onCommit={(across) => change('panes', { panes: { ...dormer.panes, across } })} />
        <NumberField label="Panes down" value={dormer.panes.down} rule={downRule} format={count} onCommit={(down) => change('panes', { panes: { ...dormer.panes, down } })} />
      </OptionGroup>
      <OptionButton selected={false} onClick={() => deleteDormer(roof, dormer.id)}>
        Delete dormer
      </OptionButton>
    </fieldset>
  )
}

export const DormerOptions: FC<{ roof: RoofShape }> = ({ roof }) => {
  const armed = useDormerPlacing((s) => s.roofId === roof.id)
  // While armed, Escape cancels the placing, before anything else hears it.
  useEffect(() => {
    if (!armed) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      event.preventDefault()
      armDormer(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [armed])
  // Leaving the card ends the placing.
  useEffect(() => () => armDormer(null), [])
  if (roofFaces(roof).length === 0) return null
  return (
    <>
      <OptionGroup label="Dormers">
        <OptionButton selected={armed} onClick={() => armDormer(armed ? null : roof.id)}>
          Add dormer
        </OptionButton>
      </OptionGroup>
      {armed ? <p className="roof-hint">Click the roof where the dormer's front goes. Escape cancels.</p> : null}
      {(roof.dormers ?? []).map((dormer, index) => (
        <DormerRow key={dormer.id} roof={roof} dormer={dormer} index={index} />
      ))}
    </>
  )
}
