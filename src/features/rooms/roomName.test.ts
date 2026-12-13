// The room name clip counts what a reader sees, so an emoji is never cut in half (v26 small, item 2).
import { describe, expect, it } from 'vitest'
import { roomName, ROOM_NAME_MAX } from './roomName'

const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'

describe('roomName clips by characters, not code units', () => {
  it('keeps a whole emoji that ends the 40th character', () => {
    expect(roomName('a'.repeat(ROOM_NAME_MAX - 1) + '\u{1F600}')).toBe('a'.repeat(ROOM_NAME_MAX - 1) + '\u{1F600}')
  })

  it('drops an emoji that would be the 41st character, rather than leave half of it', () => {
    expect(roomName('a'.repeat(ROOM_NAME_MAX) + '\u{1F600}')).toBe('a'.repeat(ROOM_NAME_MAX))
  })

  it('counts a family emoji (joined by zero-width joiners) as one character', () => {
    expect(roomName('a'.repeat(ROOM_NAME_MAX - 1) + FAMILY)).toBe('a'.repeat(ROOM_NAME_MAX - 1) + FAMILY)
    expect(roomName('a'.repeat(ROOM_NAME_MAX - 1) + FAMILY + 'z')).toBe('a'.repeat(ROOM_NAME_MAX - 1) + FAMILY)
  })

  it('leaves a short name as it is, trimmed', () => {
    expect(roomName('  Kitchen \u{1F373}  ')).toBe('Kitchen \u{1F373}')
  })
})
