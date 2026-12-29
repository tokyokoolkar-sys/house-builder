// v57 (SPEC v57 rule 21): what the wide panel has of one side of a wall: which pattern it wears, that pattern's numbers and rules, or (SPEC v16
// rule 12) the numbers of a facade that is none, and what it is made of.
import { FACADE } from '../../../core/constants'
import { facadeSidePart } from '../../../core/finishEdit'
import { useHouse } from '../../../core/store'
import type { Id, Side } from '../../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../../hud/controls'
import { FinishPicker } from '../../../hud/FinishPicker'
import { FACADE_STEP, isLouvre, setFacadeNumber, setFacadeOverOpenings, stepFacade, type FacadeNumber } from '../facadeEdit'
import { FacadeHintLines, FacadePicker, PatternCard } from './PatternCard'
import { wallHost } from './patternHost'

const NUMBERS: { key: FacadeNumber; label: string }[] = [
  { key: 'gap', label: 'Gap' },
  { key: 'depth', label: 'Depth' },
  { key: 'size', label: 'Size' },
  { key: 'spacing', label: 'Spacing' },
]

export function WallPattern({ wallId, side }: { wallId: Id; side: Side }) {
  const facade = useHouse((s) => (Object.hasOwn(s.doc.walls, wallId) ? s.doc.walls[wallId].facade?.[side] : undefined))
  const host = wallHost(wallId, side)
  const plain = facade && facade.kind !== 'pattern' ? facade : null
  return (
    <>
      <FacadePicker host={host} label="Pattern" />
      <FacadeHintLines host={host} />
      {facade?.kind === 'pattern' ? <PatternCard host={host} /> : null}
      {plain
        ? NUMBERS.map(({ key, label }) => (
            <OptionGroup key={key} label={label}>
              <NumberField
                label={label}
                value={plain[key]}
                rule={{
                  min: key === 'spacing' ? plain.size + FACADE.spacing.overSize : FACADE[key].min,
                  max: key === 'spacing' ? FACADE.spacing.max : FACADE[key].max,
                  step: FACADE_STEP,
                }}
                format={(value) => `${value.toFixed(2)} m`}
                onCommit={(value) => setFacadeNumber(wallId, side, key, value)}
                onStep={(direction) => stepFacade(wallId, side, key, direction)}
              />
            </OptionGroup>
          ))
        : null}
      {plain && isLouvre(plain.kind) ? (
        <OptionGroup label="Over openings">
          <OptionButton selected={plain.overOpenings === true} onClick={() => setFacadeOverOpenings(wallId, side, true)}>
            On
          </OptionButton>
          <OptionButton selected={plain.overOpenings !== true} onClick={() => setFacadeOverOpenings(wallId, side, false)}>
            Off
          </OptionButton>
        </OptionGroup>
      ) : null}
      {/* v40: a screen copies the material with its holes and a pattern builds its own: both draw the kind. */}
      {facade ? <FinishPicker parts={[{ key: side, label: 'Pattern', part: facadeSidePart(wallId, side), noTexture: facade.kind === 'screen' || facade.kind === 'pattern' }]} /> : null}
    </>
  )
}
