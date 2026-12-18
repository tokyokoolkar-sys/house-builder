// v41 (SPEC v41): the Paint card's Texture row. Without a texture on the brush, "Choose…" sits under Colour and above
// "Colour only"; with one, the texture stands in place of the Finish and Colour rows and "Colour only" is hidden.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { PaintOptions } from './PaintOptions'
import { useBrush } from './brushStore'

/** A server render sees each store's first state: the stores' states as they are now are lent to it (as PatternCard.test). */
function render(): string {
  const stores = [useHouse, useBrush] as const
  const firsts = stores.map((store) => store.getInitialState() as object)
  const saved = firsts.map((first) => ({ ...first }))
  stores.forEach((store, i) => Object.assign(firsts[i], store.getState()))
  try {
    return renderToStaticMarkup(<PaintOptions />)
  } finally {
    firsts.forEach((first, i) => {
      for (const key of Object.keys(first)) delete (first as Record<string, unknown>)[key]
      Object.assign(first, saved[i])
    })
  }
}

afterEach(() => useBrush.setState({ texture: undefined }))

describe('the Paint card', () => {
  it('without a texture: the finishes, the colour, then "Choose…", then Colour only', () => {
    const html = render()
    expect(html).toContain('finish-tile')
    const colour = html.indexOf('>Colour<')
    const choose = html.indexOf('Choose…')
    const only = html.indexOf('Colour only')
    expect(colour).toBeGreaterThan(-1)
    expect(choose).toBeGreaterThan(colour)
    expect(only).toBeGreaterThan(choose)
    expect(html).not.toContain('Turn 90°')
  })

  it('with a texture: the texture in place of the Finish and Colour rows, and no Colour only', () => {
    useBrush.setState({ texture: { id: 'red_brick', scale: 2, turn: 1, color: '#5a1f12' } })
    const html = render()
    expect(html).toContain('red_brick')
    expect(html).toContain('Turn 90°')
    expect(html).toContain('Remove')
    expect(html).toContain('Scale')
    expect(html).not.toContain('finish-tile')
    expect(html).not.toContain('Colour only')
    expect(html).not.toContain('>Colour<')
  })
})
