// The card of a selected room: its floor, and its ceiling when another level stands above.
import { hasLevelAbove } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { roomPart } from './roomEdit'

export function RoomOptions() {
  const selection = useUI((s): RoomSelection | null => (s.selection?.kind === 'room' ? s.selection : null))
  const hasCeiling = useHouse((s) => (selection ? hasLevelAbove(s.doc, selection.levelId) : false))
  if (!selection) return null
  const parts: PickerPart[] = [{ key: 'floor', label: 'Floor', part: roomPart(selection, 'floor') }]
  if (hasCeiling) parts.push({ key: 'ceiling', label: 'Ceiling', part: roomPart(selection, 'ceiling') })
  return (
    <>
      <FinishPicker key={selection.id} parts={parts} />
      <p className="room-hint">Del puts the room back to oak and chalk.</p>
    </>
  )
}
