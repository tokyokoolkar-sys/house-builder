// v57 (SPEC v57 rule 19): in More of drawn floors and of flat roofs: smooth corners, the smooth blend with what lies beside it, and how round.
import { ROUNDNESS_DEFAULT, ROUNDNESS_MAX, ROUNDNESS_STEP } from '../../core/constants'
import { shared } from '../../core/editEach'
import type { FloorShape, RoofShape } from '../../core/types'
import { NumberField, OptionGroup } from '../../hud/controls'
import { setRoundness, setSmoothBlend } from '../floors/blendEdit'
import { setAllSmooth, type SmoothPart } from '../floors/smoothEdit'
import { Choices } from './Choices'

/** How its points are: all of one sort, or some of each, when neither is lit. */
const cornersOf = ({ nodes, smooth }: FloorShape | RoofShape) => (!smooth?.some(Boolean) ? 'sharp' : nodes.every((_, i) => smooth[i]) ? 'smooth' : 'both')

export function CornersMore({ kind, parts }: { kind: SmoothPart; parts: readonly (FloorShape | RoofShape)[] }) {
  if (parts.length === 0) return null
  const ids = parts.map(({ id }) => id)
  const rounded = parts.filter(({ smoothBlend }) => smoothBlend)
  const round = shared(rounded, ({ roundness }) => roundness ?? ROUNDNESS_DEFAULT)
  return (
    <>
      <Choices
        label="Corners"
        choices={[{ value: 'sharp', name: 'Sharp' }, { value: 'smooth', name: 'Smooth' }]}
        now={shared(parts, cornersOf)}
        onPick={(corners) => setAllSmooth(kind, ids, corners === 'smooth')}
      />
      {parts.length === 1 ? <p className="bar-said">With Points on, a double-click on a point makes that one smooth or sharp.</p> : null}
      <Choices
        label="Smooth blend"
        choices={[{ value: 'off', name: 'Off' }, { value: 'on', name: 'On' }]}
        now={shared(parts, ({ smoothBlend }) => (smoothBlend ? 'on' : 'off'))}
        onPick={(blend) => setSmoothBlend(kind, ids, blend === 'on')}
      />
      {rounded.length > 0 ? (
        <OptionGroup label="Roundness">
          <NumberField
            label="Roundness"
            value={round.value}
            mixed={round.mixed}
            rule={{ min: 0, max: ROUNDNESS_MAX, step: ROUNDNESS_STEP }}
            format={(metres) => `${metres.toFixed(2)} m`}
            onCommit={(metres) => setRoundness(kind, rounded.map(({ id }) => id), metres)}
          />
        </OptionGroup>
      ) : null}
    </>
  )
}
