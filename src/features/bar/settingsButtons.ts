// For the settings tests: a card, the bar or a strip as a person has it, with its buttons to press (settingsHooks).
import type { ReactElement } from 'react'
import { expect } from 'vitest'
import { drawing, type Page } from './settingsHooks'
import { markup } from './testBar'

export interface Shown {
  /** Presses the button of that name. `false`: it is there, and cannot be pressed. */
  press: (name: string) => void | false
  /** Presses the first button of that name after that label, for one whose name is that of others too. */
  pressAfter: (label: string, name: string) => void | false
  /** Types that in the field of that name, and leaves it. */
  type: (name: string, text: string) => void
  /** Ticks the box of that name, or takes the tick away. */
  tick: (name: string, checked: boolean) => void
  /** as it is now */
  html: () => string
}

/** What is drawn stays open from one press to the next. */
export function shown(card: ReactElement): Shown {
  const page: Page = { states: new Map(), buttons: new Map(), order: [], fields: new Map() }
  const html = () => {
    page.fields.clear()
    page.buttons.clear()
    page.order.length = 0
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
    pressAfter(label, name) {
      page.marks = true
      const text = html()
      page.marks = false
      const from = text.indexOf(`>${label}<`)
      expect(from, label).toBeGreaterThan(-1)
      const found = [...text.slice(from).matchAll(/<button[^>]*data-made="(\d+)"[^>]*>([^<]*)</g)].find(([, , said]) => said === name)
      expect(found, `no button ${name} after ${label}`).toBeDefined()
      const button = page.order[Number(found![1])]
      if (button.disabled) return false
      button.press()
    },
    type(name, text) {
      html()
      expect([...page.fields.keys()]).toContain(name)
      // A slider, a colour and a box that is read as it is left have only one of the two.
      page.fields.get(name)!.onChange?.({ target: { value: text } })
      // Drawn again with what was typed, as the page has it when the field is left.
      html()
      const left = { dataset: {}, value: text }
      page.fields.get(name)!.onBlur?.({ target: left, currentTarget: left })
    },
    tick(name, checked) {
      html()
      expect([...page.fields.keys()]).toContain(name)
      page.fields.get(name)!.onChange!({ target: { checked } })
    },
  }
}

export const press = (card: ReactElement, name: string): void | false => shown(card).press(name)
