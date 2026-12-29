// For the settings tests: a button pressed and a number typed where they are drawn now.
import type { ReactElement } from 'react'
import { expect } from 'vitest'
import { drawn } from './settingsControls'
import { markup } from './testBar'

/** Presses a button of what `card` draws. `false`: it is there, and says why it cannot be pressed. */
export function pressIn(card: ReactElement, group: string, name: string): void | false {
  drawn.buttons.clear()
  markup(card)
  const button = drawn.buttons.get(`${group}: ${name}`)
  if (!button) throw new Error(`no ${name} under ${group}`)
  if (button.never !== undefined) {
    expect(button.never).toMatch(/\S/)
    return false
  }
  button.press()
}

export function typeIn(card: ReactElement, label: string, value: number): void {
  drawn.fields.clear()
  markup(card)
  const commit = drawn.fields.get(label)
  if (!commit) throw new Error(`no ${label}`)
  commit(value)
}
