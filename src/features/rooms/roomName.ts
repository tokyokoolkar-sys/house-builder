// v22 (SPEC v22 N1): what a room's name may be. Shared by the save's reader and the room card.
import { clipGraphemes } from '../../core/graphemes'

/** The longest a room's name may be, in characters. */
export const ROOM_NAME_MAX = 40

/** The name as stored: trimmed, and clipped to ROOM_NAME_MAX. Empty means no name (the label goes). */
export const roomName = (raw: string): string => clipGraphemes(raw.trim(), ROOM_NAME_MAX).trim()
