// v57 (SPEC v57 rule 19): a room's name, typed in its bar (SPEC v22 N1).
import { useEffect, useRef, useState } from 'react'
import { useHouse } from '../../core/store'
import type { RoomSelection } from '../../core/types'
import { useUI } from '../../core/ui'
import { nameRoom, selectedName } from '../rooms/roomLabels'
import { ROOM_NAME_MAX } from '../rooms/roomName'
import { roomNameHandlers } from '../rooms/roomNameField'

/**
 * One field for one room and stored name (its key): a new name from an undo, or another room, starts a field afresh,
 * and the old one commits on its way out what was typed in it, to the room it was made for.
 */
function Field({ selection, name }: { selection: RoomSelection; name: string }) {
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
      className="bar-field"
      aria-label="Room name"
      placeholder="Name it"
      maxLength={ROOM_NAME_MAX}
      defaultValue={name}
      onChange={handlers.onChange}
      onKeyDown={handlers.onKeyDown}
      onBlur={handlers.onBlur}
    />
  )
}

/** Committed on Enter or when the field is left, one undo step each. */
export function RoomName() {
  const selection = useUI((s): RoomSelection | null => (s.selection?.kind === 'room' ? s.selection : null))
  const name = useHouse((s) => (selection ? selectedName(s.doc, selection) : ''))
  return selection ? <Field key={`${selection.levelId}:${selection.at.x},${selection.at.z}:${name}`} selection={selection} name={name} /> : null
}
