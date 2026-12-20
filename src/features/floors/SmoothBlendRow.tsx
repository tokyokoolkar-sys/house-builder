// v46 (SPEC v46 rule 17): on a floor's card and a flat roof's, "Smooth blend" (off or on) and, while it is on,
// "Roundness": how round its corners are drawn, 0 to 3 m in 5 cm steps. A pitched roof's card has neither (its
// Points row says why).
import { ROUNDNESS_DEFAULT, ROUNDNESS_MAX, ROUNDNESS_STEP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { setRoundness, setSmoothBlend } from './blendEdit'
import type { SmoothPart } from './smoothEdit'

const formatRoundness = (metres: number) => `${metres.toFixed(2)} m`

export function SmoothBlendRow({ kind, id }: { kind: SmoothPart; id: Id }) {
  const part = useHouse((s) => (kind === 'roof' ? s.doc.roofs[id] : s.doc.floors[id]))
  const pitched = useHouse((s) => kind === 'roof' && s.doc.roofs[id]?.style !== 'flat')
  if (!part || pitched) return null
  const on = !!part.smoothBlend
  const roundness = part.roundness ?? ROUNDNESS_DEFAULT
  return (
    <>
      <OptionGroup label="Smooth blend">
        <OptionButton selected={!on} onClick={() => setSmoothBlend(kind, id, false)}>
          Off
        </OptionButton>
        <OptionButton selected={on} onClick={() => setSmoothBlend(kind, id, true)}>
          On
        </OptionButton>
      </OptionGroup>
      {on ? (
        <OptionGroup label="Roundness">
          <NumberField
            label="Roundness"
            value={roundness}
            rule={{ min: 0, max: ROUNDNESS_MAX, step: ROUNDNESS_STEP }}
            format={formatRoundness}
            onCommit={(metres) => setRoundness(kind, id, metres)}
          />
        </OptionGroup>
      ) : null}
    </>
  )
}
