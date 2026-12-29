// For the settings tests (SPEC v57 rule 36): what a card or a page of More has, by its group, read off the controls as they are drawn, so that
// a test presses what a hand would press. By itself, for a test mocks hud/controls with it: nothing here may import what draws them.
import type { ComponentProps } from 'react'

type Controls = typeof import('../../hud/controls')

export const drawn = { group: '', buttons: new Map<string, { press: () => void; never?: string }>(), fields: new Map<string, (value: number) => void>() }

/** `vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real()))` */
export const watched = (controls: Controls): Controls => ({
  ...controls,
  OptionGroup: (props: ComponentProps<Controls['OptionGroup']>) => {
    drawn.group = props.label
    return <controls.OptionGroup {...props} />
  },
  OptionButton: (props: ComponentProps<Controls['OptionButton']>) => {
    drawn.buttons.set(`${drawn.group}: ${String(props.children)}`, { press: props.onClick, ...(props.disabled && { never: props.title ?? '' }) })
    return <controls.OptionButton {...props} />
  },
  NumberField: (props: ComponentProps<Controls['NumberField']>) => {
    drawn.fields.set(props.label, props.onCommit)
    return <controls.NumberField {...props} />
  },
})
