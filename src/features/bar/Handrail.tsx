// v55 (SPEC v55 rule 36): a stair's handrail, in its bar.
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import { setStairHandrail } from '../stairs/stairEdit'
import { everyOf, type Which } from './kinds/record'
import { MIXED } from './mixed'
import { Choices, Popover } from './Popover'

const HANDRAILS = [
  { value: 'auto', label: 'By itself' },
  { value: 'none', label: 'None' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'both', label: 'Both' },
] as const

export function Handrail(which: Which) {
  const stairs = useHouse((s) => s.doc.stairs)
  const ids = everyOf(which).filter((id) => Object.hasOwn(stairs, id))
  if (ids.length === 0) return null
  const { value, mixed } = shared(ids, (id) => stairs[id].handrail ?? 'none')
  const label = mixed ? MIXED : HANDRAILS.find((choice) => choice.value === value)!.label
  return (
    <Popover
      menu="handrail"
      kind="menu"
      label={`Handrail: ${label}`}
      className="bar-button"
      width={200}
      face={
        <>
          <span>
            Handrail: <b>{label}</b>
          </span>
          <span className="bar-chevron" aria-hidden="true" />
        </>
      }
    >
      <Choices label="Handrail" value={mixed ? null : value} choices={HANDRAILS} onPick={(next) => setStairHandrail(ids, next)} />
    </Popover>
  )
}
