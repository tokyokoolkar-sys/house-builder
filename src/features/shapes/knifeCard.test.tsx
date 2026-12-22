// The knife's card (SPEC v50 rules 6, 7, 9): how it draws, and what a shape it made on a floor or a roof can be given.
import { renderToStaticMarkup } from 'react-dom/server'
import { Ray, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import { docText, parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { detachShape } from './attach'
import { flatHit } from './knife/face'
import { circleOutline } from './knife/outline'
import { flatRoof, floor, HOOK, knifed, lot, on, p, PLATE } from './knife/testFloors'
import { pushed } from './push'
import { setShapeLean } from './shapeRules'
import { setGlazed, setSkylightGlass, setSkylightUnit } from './skylight/skylightEdit'
import { SelectedShapeOptions, ShapeOptions } from './ShapeOptions'
import { useShapeTool } from './shapeToolStore'

/** A server render reads each store's first state, so the current one is poured into it (as ShapeCard.test does). */
function html(card: React.ReactElement): string {
  const stores = [useShapeTool, useHouse, useUI].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(card)
  for (const restore of stores) restore()
  return markup
}
const groups = (markup: string) => [...markup.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)

const RECT = [p(1, 0.5), p(2.5, 0.5), p(2.5, 1.5), p(1, 1.5)]
function house(): HouseDoc {
  const made = lot([floor('f', PLATE, { height: 0.4 })], [flatRoof('r', PLATE)])
  const [F, R] = [on({ kind: 'floor', id: 'f' }), on({ kind: 'roof', id: 'r' })]
  made.shapes.rect = knifed(made, F, RECT, pushed(-5, 0.4)!, 'rect')
  made.shapes.round = knifed(made, R, circleOutline(p(2, 2), 0.6), pushed(-5, 0.2)!, 'round')
  made.shapes.hook = knifed(made, F, HOOK, { mode: 'solid', depth: 0.5 }, 'hook')
  return made
}
const selected = (id: string) => {
  useUI.setState({ selection: { kind: 'shape', id }, selected: [{ kind: 'shape', id }] })
  return html(<SelectedShapeOptions />)
}

beforeEach(() => {
  useUI.setState({ viewing: null, selection: null, selected: [], toasts: [], activeLevelId: 'ground' })
  useHouse.getState().load(house())
})
afterEach(() => useShapeTool.setState({ kind: 'box', mode: 'solid', preset: null, draw: 'points' }))

describe('a shape on a roof’s slope (SPEC v50 rule 12)', () => {
  it('has a switch for the way it goes, as it stands; one on a flat roof or a floor has none', () => {
    const made = house()
    made.roofs.s = flatRoof('s', PLATE.map((q) => p(q.x + 9, q.z)), { style: 'shed' })
    const { ref } = flatHit(made, 'ground', new Ray(new Vector3(9, 20, 0), new Vector3(0, -1, 0)))!
    made.shapes.light = knifed(made, ref, RECT, { mode: 'cut', depth: 0.05 }, 'light')
    made.shapes.stack = knifed(made, ref, RECT, { mode: 'solid', depth: 1 }, 'stack')
    useHouse.getState().load(made)
    const chosen = (markup: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}<`).test(markup)
    const [light, stack] = [selected('light'), selected('stack')]
    expect([groups(light).includes('Goes in'), groups(stack).includes('Stands')]).toEqual([true, true])
    expect([chosen(light, 'Square to roof'), chosen(light, 'Upright'), chosen(stack, 'Upright')]).toEqual([true, false, true])
    setShapeLean('light', 'upright')
    expect(chosen(selected('light'), 'Upright')).toBe(true)
    for (const id of ['rect', 'round', 'hook']) expect(groups(selected(id)).some((label) => label === 'Goes in' || label === 'Stands')).toBe(false)
  })
})

describe('a hole through a roof (SPEC v50 rule 15)', () => {
  const chosen = (markup: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>(<[^>]*>)*${label}<`).test(markup)

  it('has a Glass switch, on, with a window’s Glass card: clear, double; off, the switch alone', () => {
    const card = selected('round')
    expect(groups(card)).toEqual(expect.arrayContaining(['Glass', 'Pattern', 'Tint', 'Frosted', 'Thickness']))
    expect(['Glazed', 'Clear', 'Double'].map((label) => chosen(card, label))).toEqual([true, true, true])
    setGlazed('round', false)
    expect(useHouse.getState().doc.shapes.round.open).toBe(true)
    const open = selected('round')
    expect([chosen(open, 'Open'), groups(open).includes('Pattern'), groups(open).includes('Thickness')]).toEqual([true, false, false])
    setGlazed('round', true)
    expect('open' in useHouse.getState().doc.shapes.round).toBe(false)
  })

  it('takes a glass and a thickness, one undo each, kept through save and load; the same again is no step', () => {
    const bronze = { ...DEFAULT_GLASS, tint: 'bronze' as const }
    setSkylightGlass('round', bronze)
    setSkylightUnit('round', { kind: 'thin' })
    const { doc } = useHouse.getState()
    setSkylightGlass('round', { ...bronze })
    setSkylightUnit('round', { kind: 'thin' })
    setGlazed('round', true)
    expect(useHouse.getState().doc).toBe(doc)
    const back = parseDoc(docText(doc))
    if (back instanceof Error) throw back
    expect(back.shapes.round).toEqual(doc.shapes.round)
    expect(chosen(selected('round'), 'Thin')).toBe(true)
    useHouse.getState().undo()
    useHouse.getState().undo()
    expect(['glass' in useHouse.getState().doc.shapes.round, 'unit' in useHouse.getState().doc.shapes.round]).toEqual([false, false])
  })

  it('is none in a floor, for a niche, or for a cut that is on no roof', () => {
    expect(groups(selected('rect'))).not.toContain('Glass')
    useHouse.getState().commit('Niche', (draft) => {
      delete draft.shapes.round.through
      draft.shapes.round.size.z = 0.05
    })
    expect(groups(selected('round'))).not.toContain('Glass')
    useHouse.getState().load(house())
    detachShape('round')
    expect(groups(selected('round'))).not.toContain('Glass')
    setGlazed('round', false)
    expect('open' in useHouse.getState().doc.shapes.round).toBe(false)
  })
})

describe('the knife’s tool card', () => {
  it('offers Points, Rectangle and Circle with the knife alone, each with its own hint', () => {
    expect(groups(html(<ShapeOptions />))).not.toContain('Draw')
    useShapeTool.getState().setKind('knife')
    const hints = (['points', 'rectangle', 'circle'] as const).map((draw) => {
      useShapeTool.getState().setDraw(draw)
      const markup = html(<ShapeOptions />)
      expect(groups(markup)).toContain('Draw')
      return /<p class="shape-hint">([^<]*)</.exec(markup)![1]
    })
    expect(new Set(hints).size).toBe(3)
    for (const hint of hints) expect(hint).toContain('floor')
  })
})

describe('the card of a shape on a floor or a roof', () => {
  it('types a rectangle’s two sides, a circle’s diameter, and only the depth of any other outline', () => {
    expect(groups(selected('rect'))).toEqual(expect.arrayContaining(['Width', 'Length', 'Depth']))
    expect(groups(selected('round'))).toEqual(expect.arrayContaining(['Diameter', 'Depth']))
    expect(groups(selected('round'))).not.toContain('Width')
    expect(groups(selected('hook'))).toContain('Depth')
    expect(groups(selected('hook'))).not.toContain('Width')
  })

  it('says what it is on, with Detach in place of Lift; let go of, it has its Lift back', () => {
    expect(groups(selected('rect'))).toContain('On floor')
    expect(groups(selected('round'))).toContain('On roof')
    expect(groups(selected('rect'))).not.toContain('Lift')
    expect(selected('rect')).toContain('Detach')
    detachShape('rect')
    expect(groups(selected('rect'))).toContain('Lift')
    expect(selected('rect')).not.toContain('Detach')
  })
})
