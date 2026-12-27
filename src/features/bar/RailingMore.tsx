// v55 (SPEC v55 rule 45): what More has of a railing: its height, its glass, a screen's pattern and what it follows.
import { RAILING_MIN } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { NumberField, OptionGroup } from '../../hud/controls'
import { FacadeHintLines, FacadePicker, PatternCard } from '../facade/card/PatternCard'
import { screenHost } from '../facade/card/patternHost'
import { FollowsGroup } from '../follow/FollowRows'
import { useFollowerOf } from '../follow/useFollower'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { editRailing, editRailingGlass } from '../railings/railingEdit'
import { railingMax } from '../railings/railingKinds'
import { stepRailingHeight } from '../railings/railingSettings'

/** v36 (SPEC v36 rule 14): a screen's pattern, with the wall's own pattern card. */
function ScreenPattern({ id, pattern }: { id: Id; pattern: boolean }) {
  const host = screenHost(id)
  return (
    <>
      <FacadePicker host={host} label="Pattern" />
      <FacadeHintLines host={host} />
      {pattern ? <PatternCard host={host} /> : null}
    </>
  )
}

export function RailingMore({ id }: { id: Id }) {
  const railing = useHouse((s) => (Object.hasOwn(s.doc.railings, id) ? s.doc.railings[id] : undefined))
  const follows = useFollowerOf('railing', id) !== undefined
  if (!railing) return null
  const { kind, height } = railing
  return (
    <>
      <FollowsGroup kind="railing" id={id} />
      {/* v48 (SPEC v48 rules 5 and 19): the height of one that follows is its source's. */}
      {follows ? null : (
        <OptionGroup label="Height">
          <NumberField
            label="Height"
            value={height}
            rule={{ min: RAILING_MIN, max: railingMax(kind), step: 0.05 }}
            format={(value) => `${value.toFixed(2)} m`}
            onCommit={(next) => editRailing(id, { height: next })}
            onStep={(direction) => editRailing(id, { height: stepRailingHeight(height, direction, kind) })}
          />
        </OptionGroup>
      )}
      {kind === 'glass' ? <GlassControls key={id} glass={glassOfItem(railing)} onChange={(glass) => editRailingGlass(id, glass)} /> : null}
      {kind === 'screen' ? <ScreenPattern key={id} id={id} pattern={railing.facade?.kind === 'pattern'} /> : null}
    </>
  )
}
