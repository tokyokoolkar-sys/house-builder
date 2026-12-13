// The card of a selected room: its name (v22), its floor, and its ceiling when another level stands above.
import type { KeyboardEvent } from 'react'
import { hasLevelAbove } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { roomPart } from './roomEdit'
import { nameRoom, selectedName } from './roomLabels'
import { ROOM_NAME_MAX } from './roomName'

/** v22 (SPEC v22 N1): the room's name, committed on Enter or when the field is left, one undo step each. */
function RoomNameField({ selection }: { selection: RoomSelection }) {
  const name = useHouse((s) => selectedName(s.doc, selection))
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      nameRoom(selection, event.currentTarget.value)
      event.currentTarget.blur()
    } else if (event.key === 'Escape') {
      // Back to the stored name; leaving the field then changes nothing.
      event.currentTarget.value = name
      event.currentTarget.blur()
    }
  }
  return (
    <label className="room-name">
      Name{' '}
      <input
        // A new name from an undo, or another room, starts the field afresh.
        key={`${selection.levelId}:${selection.at.x},${selection.at.z}:${name}`}
        type="text"
        className="project-name-field"
        aria-label="Room name"
        placeholder="Room"
        maxLength={ROOM_NAME_MAX}
        defaultValue={name}
        onKeyDown={onKeyDown}
        onBlur={(event) => void nameRoom(selection, event.currentTarget.value)}
      />
    </label>
  )
}

export function RoomOptions() {
  const selection = useUI((s): RoomSelection | null => (s.selection?.kind === 'room' ? s.selection : null))
  const hasCeiling = useHouse((s) => (selection ? hasLevelAbove(s.doc, selection.levelId) : false))
  if (!selection) return null
  const parts: PickerPart[] = [{ key: 'floor', label: 'Floor', part: roomPart(selection, 'floor') }]
  if (hasCeiling) parts.push({ key: 'ceiling', label: 'Ceiling', part: roomPart(selection, 'ceiling') })
  return (
    <>
      <RoomNameField selection={selection} />
      <FinishPicker key={selection.id} parts={parts} />
      <p className="room-hint">Del puts the room back to oak and chalk.</p>
    </>
  )
}
