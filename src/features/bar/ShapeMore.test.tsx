// What the bar and More have of shapes (SPEC v57 rules 17 and 19): adds or cuts, Tilt, letting go, leaning, and the glass of a hole in a roof.
import { createElement } from 'react'
import { Ray, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionsCard } from '../../hud/OptionsCard'
import { detachShape } from '../shapes/attach'
import { flatHit } from '../shapes/knife/face'
import { circleOutline } from '../shapes/knife/outline'
import { flatRoof, floor, HOOK, knifed, lot, on, p, PLATE } from '../shapes/knife/testFloors'
import { pushed } from '../shapes/push'
import { newShape } from '../shapes/shapeRules'
import { setGlazed, setSkylightGlass, setSkylightUnit } from '../shapes/skylight/skylightEdit'
import { HELD_BY } from './kinds/shape'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { shown } from './settingsButtons'
import { more } from './settingsFollow'
import { pressIn } from './settingsPress'
import { markup, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const RECT = [p(1, 0.5), p(2.5, 0.5), p(2.5, 1.5), p(1, 1.5)]
/** On a floor a rectangle cut and a hook, on a flat roof a round hole; on a slope a cut and a solid; a box on nothing. */
function house(): HouseDoc {
  const made = lot([floor('f', PLATE, { height: 0.4 })], [flatRoof('r', PLATE), flatRoof('s', PLATE.map((q) => p(q.x + 9, q.z)), { style: 'shed' })])
  const [F, R] = [on({ kind: 'floor', id: 'f' }), on({ kind: 'roof', id: 'r' })]
  made.shapes.rect = knifed(made, F, RECT, pushed(-5, 0.4)!, 'rect')
  made.shapes.hook = knifed(made, F, HOOK, { mode: 'solid', depth: 0.5 }, 'hook')
  made.shapes.round = knifed(made, R, circleOutline(p(2, 2), 0.6), pushed(-5, 0.2)!, 'round')
  made.shapes.other = knifed(made, R, circleOutline(p(-1, 0), 0.3), pushed(-5, 0.2)!, 'other')
  const { ref } = flatHit(made, 'ground', new Ray(new Vector3(9, 20, 0), new Vector3(0, -1, 0)))!
  made.shapes.light = knifed(made, ref, RECT, { mode: 'cut', depth: 0.05 }, 'light')
  made.shapes.stack = knifed(made, ref, RECT, { mode: 'solid', depth: 1 }, 'stack')
  made.shapes.box = newShape('box', 'ground', 'box', 'solid', p(-8, 0))
  return made
}

const doc = () => useHouse.getState().doc
const own = (id: string): FreeShape => doc().shapes[id]
const select = (...ids: string[]) => {
  useUI.getState().setSelected(ids.map((id) => ({ kind: 'shape', id })))
}
const groups = (html: string) => [...html.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)
const moreOf = (...ids: string[]) => {
  select(...ids)
  return shown(more()).html()
}
const lit = (html: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>(<[^>]*>)*${label}<`).test(html)
const bar = () => shown(createElement(SelectionBar))
const labels = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)

beforeEach(() => open(house()))

describe('the bar', () => {
  it('has a shape, and no card; its small picture is none', () => {
    select('box')
    expect(markup(<OptionsCard />)).toBe('')
    expect(bar().html()).toContain('<strong class="bar-name">Shape</strong>')
    expect(bar().html()).not.toContain('bar-look')
  })

  it('says whether it adds or cuts, and changes that', () => {
    select('box')
    expect([lit(bar().html(), 'Adds'), lit(bar().html(), 'Cuts')]).toEqual([true, false])
    bar().press('Cuts')
    expect([own('box').mode, lit(bar().html(), 'Cuts'), labels()]).toEqual(['cut', true, ['Edit shape']])
  })

  it('a cut has no colour', () => {
    select('box')
    expect(bar().html()).toContain('Colour: Shape')
    bar().press('Cuts')
    expect(bar().html()).not.toContain('Colour: Shape')
  })

  it('of several that differ lights neither, and gives a press to all in one step', () => {
    select('box', 'rect')
    expect([lit(bar().html(), 'Adds'), lit(bar().html(), 'Cuts')]).toEqual([false, false])
    bar().press('Cuts')
    expect([own('box').mode, own('rect').mode, labels()]).toEqual(['cut', 'cut', ['Edit shape']])
  })

  it('Tilt shows the rings that lean it, and is grey where there is none', () => {
    const tilt = () => /<button[^>]*>Tilt<\/button>/.exec(bar().html())![0]
    select('box')
    expect(tilt()).not.toContain('disabled')
    bar().press('Tilt')
    expect([useUI.getState().editing, lit(bar().html(), 'Tilt')]).toEqual([true, true])
    for (const id of ['rect', 'round', 'stack']) {
      select(id)
      expect(tilt()).toContain(`title="${HELD_BY.face}"`)
    }
  })
})

describe('letting go', () => {
  it('is there for what is on something, by its name; let go of, it stands where it stood', () => {
    expect([groups(moreOf('rect'))[0], groups(moreOf('round'))[0]]).toEqual(['On floor', 'On roof'])
    expect(moreOf('box')).not.toContain('Detach')
    select('rect')
    const { at, lift } = own('rect')
    shown(more()).press('Detach')
    expect(own('rect')).toMatchObject({ at, lift })
    expect([own('rect').host, labels()]).toEqual([undefined, ['Detach shape']])
    expect(moreOf('rect')).not.toContain('Detach')
  })

  it('of several, all at once', () => {
    expect(groups(moreOf('box', 'rect', 'round'))).toContain('On walls, floors and roofs')
    shown(more()).press('Detach')
    expect([own('rect').host, own('round').host, labels()]).toEqual([undefined, undefined, ['Detach shape']])
  })
})

describe('on a roof’s slope (SPEC v50 rule 12)', () => {
  it('has a line for the way it goes, as it stands; one on a flat roof or a floor has none', () => {
    const [light, stack] = [moreOf('light'), moreOf('stack')]
    expect([groups(light).includes('Goes in'), groups(stack).includes('Stands')]).toEqual([true, true])
    expect([lit(light, 'Square to roof'), lit(light, 'Upright'), lit(stack, 'Upright')]).toEqual([true, false, true])
    select('light')
    pressIn(more(), 'Goes in', 'Upright')
    expect(lit(moreOf('light'), 'Upright')).toBe(true)
    for (const id of ['rect', 'round', 'hook', 'box']) expect(groups(moreOf(id)).some((label) => label === 'Goes in' || label === 'Stands')).toBe(false)
  })

  it('of two that differ says so, and both get what is pressed', () => {
    expect(moreOf('light', 'stack')).toContain('Mixed')
    pressIn(more(), 'Stands or goes in', 'Square to roof')
    expect([own('light').lean ?? 'square', own('stack').lean]).toEqual(['square', 'square'])
  })
})

describe('a hole through a roof (SPEC v50 rule 15)', () => {
  it('has its glass on, with a window’s lines: clear, double; off, the switch alone', () => {
    const card = moreOf('round')
    expect(groups(card)).toEqual(expect.arrayContaining(['Glass', 'Pattern', 'Tint', 'Frosted', 'Thickness']))
    expect(['Glazed', 'Clear', 'Double'].map((label) => lit(card, label))).toEqual([true, true, true])
    pressIn(more(), 'Glass', 'Open')
    expect(own('round').open).toBe(true)
    const off = moreOf('round')
    expect([lit(off, 'Open'), groups(off).includes('Pattern'), groups(off).includes('Thickness')]).toEqual([true, false, false])
    pressIn(more(), 'Glass', 'Glazed')
    expect('open' in own('round')).toBe(false)
  })

  it('takes a glass and a thickness, one undo each, kept through save and load; the same again is no step', () => {
    const bronze = { ...DEFAULT_GLASS, tint: 'bronze' as const }
    setSkylightGlass('round', bronze)
    setSkylightUnit('round', { kind: 'thin' })
    const now = doc()
    setSkylightGlass('round', { ...bronze })
    setSkylightUnit('round', { kind: 'thin' })
    setGlazed('round', true)
    expect(doc()).toBe(now)
    const back = parseDoc(docText(now))
    if (back instanceof Error) throw back
    expect(back.shapes.round).toEqual(now.shapes.round)
    expect(lit(moreOf('round'), 'Thin')).toBe(true)
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(['glass' in own('round'), 'unit' in own('round')]).toEqual([false, false])
  })

  it('of two with different glass: what is pressed changes that alone in each', () => {
    setSkylightGlass('round', { ...DEFAULT_GLASS, tint: 'bronze' })
    setSkylightGlass('other', { ...DEFAULT_GLASS, tint: 'blue' })
    expect(moreOf('round', 'other')).toContain('Mixed')
    pressIn(more(), 'Pattern', 'Hammered')
    expect([own('round').glass, own('other').glass]).toMatchObject([{ tint: 'bronze', pattern: 'hammered' }, { tint: 'blue', pattern: 'hammered' }])
  })

  it('is none in a floor, for a niche, or for a cut that is on no roof', () => {
    expect(groups(moreOf('rect'))).not.toContain('Glass')
    useHouse.getState().commit('Niche', (draft) => {
      delete draft.shapes.round.through
      draft.shapes.round.size.z = 0.05
    })
    expect(groups(moreOf('round'))).not.toContain('Glass')
    detachShape('other')
    expect(groups(moreOf('other'))).not.toContain('Glass')
    setGlazed('other', false)
    expect('open' in own('other')).toBe(false)
  })
})

it('what cannot stays as it was, and one message says why', () => {
  const made = house()
  made.floors.f.height = -0.5
  made.shapes = { hook: made.shapes.hook, box: made.shapes.box }
  open(made)
  select('box', 'hook')
  bar().press('Cuts')
  expect([own('box').mode, own('hook').mode]).toEqual(['cut', 'solid'])
  expect(toasts()).toEqual(['1 of 2 stays as it was: Only the ground is under a sunken floor'])
  expect(shown(createElement(More)).html()).toBe('')
})
