// v55 (SPEC v55 rule 45): what More has of a railing: its height, its glass and a screen's pattern.
import { RAILING_MIN } from '../../core/constants'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { NumberField, OptionGroup } from '../../hud/controls'
import { FacadeHintLines, FacadePicker, PatternCard } from '../facade/card/PatternCard'
import { screenHost } from '../facade/card/patternHost'
import { presetOf } from '../facade/card/presets'
import { followerOfSelection } from '../follow/group'
import { differing } from '../glass/differing'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { editRailing, editRailingGlass } from '../railings/railingEdit'
import { railingMax } from '../railings/railingKinds'
import { stepRailingHeight } from '../railings/railingSettings'
import { everyOf, type Which } from './kinds/record'
import { WideLine } from './WidePanel'

/** v36 (SPEC v36 rule 14): a screen's pattern, with the wall's own pattern card; v57 (SPEC v57 rule 21): in the wide panel. */
export function ScreenPattern({ id }: { id: Id }) {
  const host = screenHost(id)
  const pattern = useHouse((s) => s.doc.railings[id]?.facade?.kind === 'pattern')
  return (
    <>
      <FacadePicker host={host} label="Pattern" />
      <FacadeHintLines host={host} />
      {pattern ? <PatternCard host={host} /> : null}
    </>
  )
}

export function RailingMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const { id } = which
  const several = which.ids !== undefined
  const railings = everyOf(which).flatMap((one) => (Object.hasOwn(doc.railings, one) ? [doc.railings[one]] : []))
  const railing = railings.at(-1)
  if (!railing) return null
  const { kind } = railing
  // v48 (SPEC v48 rules 5 and 19): the height of one that follows is its source's.
  const free = railings.filter((one) => !followerOfSelection(doc, { kind: 'railing', id: one.id }))
  const freeIds = free.map((one) => one.id)
  const height = shared(free, (one) => one.height)
  // What one step more may come to: each is held to its own kind besides.
  const tallest = free.reduce((most, one) => (railingMax(one.kind) > railingMax(most) ? one.kind : most), kind)
  const panes = railings.filter((one) => one.kind === 'glass')
  const glasses = panes.map(glassOfItem)
  return (
    <>
      {free.length === 0 ? null : (
        <OptionGroup label="Height">
          <NumberField
            label="Height"
            value={height.value}
            mixed={height.mixed}
            rule={{ min: RAILING_MIN, max: railingMax(tallest), step: 0.05 }}
            format={(value) => `${value.toFixed(2)} m`}
            onCommit={(next) => editRailing(freeIds, { height: next })}
            onStep={(direction) => editRailing(freeIds, { height: (own) => stepRailingHeight(own, direction, tallest) })}
          />
        </OptionGroup>
      )}
      {glasses.length > 0 ? (
        <GlassControls key={id} glass={glasses[glasses.length - 1]} mixed={differing(glasses)} onChange={(_glass, to) => editRailingGlass(panes.map((one) => one.id), to)} />
      ) : null}
      {/* Its pattern is one screen's own work, cell by cell. */}
      {kind === 'screen' && !several ? <WideLine label="Pattern" value={railing.facade ? (presetOf(railing.facade)?.name ?? 'Pattern') : 'None'} what="pattern" /> : null}
    </>
  )
}
