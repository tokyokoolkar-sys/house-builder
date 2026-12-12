// The roof tool's card shows what the next roof is made with (SPEC v19 rule 3).
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { MANSARD_OVERHANG_MAX } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { newRoof } from './room'
import { RoofOptions } from './RoofOptions'
import { toolChoices } from './toolChoices'

/** A server render reads each store's first state, so the current one is poured into it (as styleCards.test does). */
function html(): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<RoofOptions />)
  restore.forEach((undo) => undo())
  return markup
}

const square = { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], bulges: [0, 0, 0, 0] }
/** What the Overhang field reads, as the metres it shows. */
const overhangShown = (): number => Number(/Overhang[\s\S]*?value="([\d.]+) m"/.exec(html())![1])
/** The overhangs the next roof is made with. */
const made = (): number[] => newRoof('r', square, toolChoices()).overhangs

const initial = useUI.getState()
afterEach(() => useUI.setState({ roofStyle: initial.roofStyle, roofSettings: initial.roofSettings }))

describe('the roof tool’s Overhang field', () => {
  it('shows the cap a new mansard is held to, which is what it is made with', () => {
    useUI.getState().setRoofSettings({ overhang: 0.3 })
    useUI.getState().setRoofStyle('mansard')
    expect(overhangShown()).toBe(MANSARD_OVERHANG_MAX)
    expect(made()).toEqual([0.1, 0.1, 0.1, 0.1])
  })

  it('shows a smaller typed value under Mansard, and the roof is made with it', () => {
    useUI.getState().setRoofStyle('mansard')
    useUI.getState().setRoofSettings({ overhang: 0.05 })
    expect(overhangShown()).toBe(0.05)
    expect(made()).toEqual([0.05, 0.05, 0.05, 0.05])
  })

  it('shows the tool’s own overhang for every other style, and the roof is made with it', () => {
    useUI.getState().setRoofSettings({ overhang: 0.3 })
    for (const style of ['flat', 'gable', 'hip', 'shed', 'butterfly'] as const) {
      useUI.getState().setRoofStyle(style)
      expect(overhangShown()).toBe(0.3)
      expect(made()).toEqual([0.3, 0.3, 0.3, 0.3])
    }
  })
})
