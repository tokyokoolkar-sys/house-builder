// The knife's card (SPEC v50 rule 6): how it draws.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { ShapeOptions } from './ShapeOptions'
import { useShapeTool } from './shapeToolStore'

/** A server render reads each store's first state, so the current one is poured into it (as ShapeOptions.test does). */
function html(card: React.ReactElement): string {
  const first = useShapeTool.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useShapeTool.getState())
  const markup = renderToStaticMarkup(card)
  Object.assign(first, saved)
  return markup
}
const groups = (markup: string) => [...markup.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)

afterEach(() => useShapeTool.setState({ kind: 'box', mode: 'solid', preset: null, draw: 'points' }))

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
