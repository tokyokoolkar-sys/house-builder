// The card of a selected room: its name (v22), its floor, and its ceiling when another level stands above.
import { useEffect, useRef, useState } from 'react'
import { hasLevelAbove } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { roomPart } from './roomEdit'
import { nameRoom, selectedName } from './roomLabels'
import { ROOM_NAME_MAX } from './roomName'
import { roomNameHandlers } from './roomNameField'

/**
 * One field for one room and stored name (its key): a new name from an undo, or another room, starts a field afresh,
 * and the old one commits on its way out what was typed in it, to the room it was made for.
 */
function RoomNameInput({ selection, name }: { selection: RoomSelection; name: string }) {
  // A plain holder, not a ref: the handlers read and write it only in events and on unmount.
  const [pending] = useState(() => ({ current: null as string | null }))
  const handlers = roomNameHandlers(pending, (value) => void nameRoom(selection, value), () => name)
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  useEffect(() => {
    const current = latest
    return () => current.current.onUnmount()
  }, [])
  return (
    <input
      type="text"
      className="project-name-field"
      aria-label="Room name"
      placeholder="Room"
      maxLength={ROOM_NAME_MAX}
      defaultValue={name}
      onChange={handlers.onChange}
      onKeyDown={handlers.onKeyDown}
      onBlur={handlers.onBlur}
    />
  )
}

/** v22 (SPEC v22 N1): the room's name, committed on Enter or when the field is left, one undo step each. */
function RoomNameField({ selection }: { selection: RoomSelection }) {
  const name = useHouse((s) => selectedName(s.doc, selection))
  return (
    <label className="room-name">
      Name{' '}
      <RoomNameInput key={`${selection.levelId}:${selection.at.x},${selection.at.z}:${name}`} selection={selection} name={name} />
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
