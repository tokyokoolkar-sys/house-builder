// For the settings tests: a card, the bar or a strip as a person has it, with its buttons to press (settingsHooks).
import type { ReactElement } from 'react'
import { expect } from 'vitest'
import { drawing, type Page } from './settingsHooks'
import { markup } from './testBar'

export interface Shown {
  /** Presses the button of that name. `false`: it is there, and cannot be pressed. */
  press: (name: string) => void | false
  /** Types that in the field of that name, and leaves it. */
  type: (name: string, text: string) => void
  /** as it is now */
  html: () => string
}

/** What is drawn stays open from one press to the next. */
export function shown(card: ReactElement): Shown {
  const page: Page = { states: new Map(), buttons: new Map(), fields: new Map() }
  const html = () => {
    page.fields.clear()
    page.buttons.clear()
    drawing.page = page
    try {
      return markup(card)
    } finally {
      drawing.page = null
    }
  }
  return {
    html,
    press(name) {
      html()
      // Some tell more after their name: "Edit cell", and how many parts it has.
      const button = page.buttons.get(name) ?? [...page.buttons].find(([said]) => said.startsWith(name))?.[1]
      expect(button, `no button ${name} among: ${[...page.buttons.keys()].join(', ')}`).toBeDefined()
      if (button!.disabled) return false
      button!.press()
    },
    type(name, text) {
      html()
      expect([...page.fields.keys()]).toContain(name)
      page.fields.get(name)!.onChange!({ target: { value: text } })
      // Drawn again with what was typed, as the page has it when the field is left.
      html()
      page.fields.get(name)!.onBlur!({ currentTarget: { dataset: {} } })
    },
  }
}

export const press = (card: ReactElement, name: string): void | false => shown(card).press(name)
