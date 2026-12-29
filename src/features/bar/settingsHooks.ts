// For the settings tests (SPEC v57 rule 36): React as those tests have it, so that they press the buttons themselves. A button is found by the name it
// has for a person, and what a part of a card remembers (useState) stays from one time it is drawn to the next, though each is drawn to text.
// By itself, for a test mocks React with it: nothing here may import what draws anything.
import type { ReactElement, ReactNode } from 'react'

type Module = Record<string, unknown>
type Run = (...all: unknown[]) => unknown

interface Field {
  onChange?: (event: object) => void
  onBlur?: (event: object) => void
}
/** The page being drawn, while one is: what its parts remember, by their place in it, its buttons, and its fields by name. */
export interface Page {
  marks?: boolean
  states: Map<string, unknown>
  buttons: Map<string, { press: () => void; disabled: boolean }>
  /** all the buttons, each with its place here in `data-made`: for a row of which other rows have the same names */
  order: { press: () => void; disabled: boolean }[]
  fields: Map<string, Field>
}
export const drawing: { page: Page | null } = { page: null }

const wordsIn = (children: unknown): string => {
  if (Array.isArray(children)) return children.map(wordsIn).join('')
  if (typeof children === 'string' || typeof children === 'number') return `${children}`
  return wordsIn((children as ReactElement<{ children?: ReactNode }> | null | undefined)?.props?.children ?? '')
}

const made =
  (make: unknown): Run =>
  (type, given, ...rest) => {
    let marked = given
    if (type === 'button' && drawing.page) {
      const props = given as { onClick?: (event: object) => void; disabled?: boolean; children?: ReactNode; 'aria-label'?: string }
      const press = () => props.onClick?.({ detail: 1, stopPropagation: () => {}, preventDefault: () => {} })
      const name = (props['aria-label'] ?? wordsIn(props.children)).trim()
      drawing.page.order.push({ press, disabled: props.disabled === true })
      marked = { ...props, 'data-made': drawing.page.order.length - 1 }
      // Of two with one name the upper: Stone is a finish and a colour.
      if (!drawing.page.buttons.has(name)) drawing.page.buttons.set(name, { press, disabled: props.disabled === true })
    }
    if (type === 'input') drawing.page?.fields.set((given as { 'aria-label'?: string })['aria-label'] ?? '', given as Field)
    return (make as Run)(type, drawing.page?.marks ? marked : given, ...rest)
  }

/** `vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))` */
export const watchedElements = (runtime: Module): Module => ({ ...runtime, jsx: made(runtime.jsx), jsxs: made(runtime.jsxs), jsxDEV: made(runtime.jsxDEV) })

/** `vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))` */
export const watchedReact = (react: Module): Module => ({
  ...react,
  useState: (first: unknown) => {
    const { page } = drawing
    // One mounted in the scene is as ever.
    if (!page) return (react.useState as Run)(first)
    const place = (react.useId as () => string)()
    if (!page.states.has(place)) page.states.set(place, typeof first === 'function' ? first() : first)
    const now = page.states.get(place)
    return [now, (next: unknown) => page.states.set(place, typeof next === 'function' ? next(page.states.get(place)) : next)]
  },
})
