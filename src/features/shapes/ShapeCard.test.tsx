// A selected shape's card (SPEC v10 Card): which fields it shows for which shape.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FreeShape, FreeShapeKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionsCard } from '../../hud/OptionsCard'
import { SelectedShapeOptions } from './ShapeOptions'
import { newShape } from './shapeRules'

/** A server render reads each store's first state, so the current one is poured into it for the render (as cardRow.test does). */
function html(element = <SelectedShapeOptions />): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}
const legends = (markup: string) => [...markup.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, text]) => text)
const NOTE = 'Doesn&#x27;t cut roofs or slabs yet'

function select(patch: Partial<FreeShape> = {}, kind: FreeShapeKind = 'box') {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.floors.f = {
    id: 'f',
    levelId: 'up',
    nodes: [{ x: -2, z: -2 }, { x: 2, z: -2 }, { x: 2, z: 2 }, { x: -2, z: 2 }],
    height: 0,
    finish: { kind: 'oak', color: 'oak' } as never,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.shapes.s = { ...newShape('s', 'ground', kind, 'solid', { x: 0, z: 0 }), ...patch }
  useHouse.getState().load(doc)
  useUI.getState().setSelection({ kind: 'shape', id: 's' })
}

beforeEach(() => useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] }))

describe('the shape card', () => {
  it.each<[FreeShapeKind, string[]]>([
    ['box', ['Width', 'Depth', 'Height']],
    ['wedge', ['Width', 'Depth', 'Height']],
    ['cylinder', ['Diameter', 'Height']],
    ['cone', ['Diameter', 'Height']],
    ['sphere', ['Diameter']],
    ['prism', ['Depth']],
  ])('sizes a %s by its own fields, then Lift', (kind, sizes) => {
    select({ outline: kind === 'prism' ? [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }] : undefined }, kind)
    // v40: and the Texture row under Colour (SPEC v40 rule 3).
    expect(legends(html())).toEqual(['Makes', ...sizes, 'Lift', 'Finish', 'Colour', 'Texture'])
  })

  it('is titled "Shape" and starts with the card row, every button live', () => {
    select()
    const card = html(<OptionsCard />)
    expect(card).toContain('<h2>Shape</h2>')
    expect(card).toContain('aria-label="Rotate left"')
    expect(card).toContain('>Duplicate</button>')
    expect(card).toContain('>Delete</button>')
  })

  it('gives a cut no finish', () => {
    select({ mode: 'cut' })
    expect(legends(html())).not.toContain('Finish')
    expect(legends(html())).not.toContain('Colour')
    expect(legends(html())).not.toContain('Texture')
  })

  it('says "On wall" with Detach only while attached', () => {
    select()
    expect(html()).not.toContain('Detach')
    select({ attach: { wallId: 'w', offset: 1, side: 'left' } })
    expect(legends(html())).toContain('On wall')
    expect(html()).toContain('>Detach</button>')
  })

  it('no longer says a cut leaves roofs and slabs whole: it cuts them (SPEC v14 rule 17)', () => {
    // The upper slab hangs from 3 m to 3.2 m.
    select({ mode: 'cut', lift: 2.5 })
    expect(html()).not.toContain(NOTE)
    select({ mode: 'cut', lift: 0 })
    expect(html()).not.toContain(NOTE)
  })
})
