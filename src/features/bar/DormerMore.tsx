// v57 (SPEC v57 rule 19): what More has of a dormer: its slope and its window. Its place, width and front stand on it.
import { DORMER_PITCH_MIN, ROOF_PITCH_MAX, WINDOW_STYLES } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Dormer } from '../../core/types'
import { NumberField, OptionGroup } from '../../hud/controls'
import { DEGREE_STEPS } from '../../scene/arrowMath'
import { paneLimits } from '../openings/panesShown'
import { commitDormer } from '../roofs/dormerEdit'
import { dormerWindowSize } from '../roofs/dormers'
import { degrees } from '../roofs/fields'
import { heldDormer, useHeldDormer } from '../roofs/heldDormer'
import { Choices } from './Choices'

const PITCH_RULE = { min: DORMER_PITCH_MIN, max: ROOF_PITCH_MAX, ...DEGREE_STEPS }
const WINDOWS = { classic: 'Classic', modern: 'Modern' } as const
const PANES = [
  { way: 'across', label: 'Panes across' },
  { way: 'down', label: 'Panes down' },
] as const

export function DormerMore() {
  // Read anew when another is held or the house changes.
  useHeldDormer((s) => s.held)
  useHouse((s) => s.doc)
  const held = heldDormer()
  if (!held) return null
  const { roof, dormer } = held
  const change = (what: string, patch: Partial<Dormer>) => void commitDormer(`Change dormer ${what}`, roof, { ...dormer, ...patch })
  // No more panes than are drawn (SPEC v21 rule P1).
  const limits = paneLimits(dormerWindowSize(dormer))
  return (
    <>
      <OptionGroup label="Slope">
        <NumberField label="Slope" value={dormer.pitchDeg} rule={PITCH_RULE} format={degrees} onCommit={(pitchDeg) => change('pitch', { pitchDeg })} />
      </OptionGroup>
      <Choices
        label="Window"
        choices={WINDOW_STYLES.map((style) => ({ value: style, name: WINDOWS[style] }))}
        now={{ value: dormer.windowStyle, mixed: false }}
        onPick={(windowStyle) => change('window', { windowStyle })}
      />
      {PANES.map(({ way, label }) => (
        <OptionGroup key={way} label={label}>
          <NumberField
            label={label}
            value={Math.min(dormer.panes[way], limits[way])}
            rule={{ min: 1, max: limits[way], step: 1 }}
            format={String}
            onCommit={(count) => change('panes', { panes: { ...dormer.panes, [way]: count } })}
          />
        </OptionGroup>
      ))}
    </>
  )
}
