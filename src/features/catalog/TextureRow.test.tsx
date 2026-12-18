// v40 (SPEC v40 rules 3-4): the Texture row a finish card shows, through the shared picker.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { wallSidePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { CatalogTexture, HouseDoc, Wall } from '../../core/types'
import { FinishPicker, type PickerPart } from '../../hud/FinishPicker'
import { CATALOG_CAP } from './catalogRules'

const BRICK: CatalogTexture = { id: 'red_brick', scale: 2.5, turn: 1 }

const wall = (id: string, texture?: CatalogTexture): Wall => ({
  id,
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'brick', color: '#a85d42', ...(texture && { texture }) }, right: { kind: 'plaster', color: 'chalk' } },
})

function load(...walls: Wall[]) {
  const doc: HouseDoc = emptyDoc()
  for (const w of walls) doc.walls[w.id] = w
  useHouse.getState().load(doc)
}

/** A server render sees each store's first state: the store's state as it is now is lent to it (as PatternCard.test). */
function render(parts: PickerPart[]): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  try {
    return renderToStaticMarkup(<FinishPicker parts={parts} />)
  } finally {
    Object.assign(first, saved)
  }
}
const side = (extra: Partial<PickerPart> = {}): PickerPart[] => [{ key: 'left', label: 'Side A', part: wallSidePart('w', 'left'), ...extra }]

beforeEach(() => load(wall('w')))

describe('the Texture row', () => {
  it('without a texture: "Choose…" under the Finish and Colour rows', () => {
    const html = render(side())
    expect(html).toContain('Choose…')
    expect(html).toContain('class="finish-tile"')
    expect(html.indexOf('Colour')).toBeLessThan(html.indexOf('Choose…'))
  })

  it('with one: its thumbnail, its name, Scale, Turn 90° and Remove, in place of Finish and Colour', () => {
    load(wall('w', BRICK))
    const html = render(side())
    expect(html).not.toContain('class="finish-tile"')
    expect(html).not.toContain('class="finish-chip"')
    expect(html).toContain('cdn.polyhaven.com/asset_img/thumbs/red_brick.png')
    // The list is not here in a static render: the id stands for the name.
    expect(html).toContain('red_brick')
    expect(html).toContain('aria-label="Scale"')
    expect(html).toContain('value="2.5×"')
    expect(html).toContain('Turn 90°')
    expect(html).toContain('Remove')
    expect(html).not.toContain('Not drawn')
  })

  it('a part that takes none (a facade screen or pattern): no row, and its Finish and Colour as before', () => {
    load(wall('w', BRICK))
    const html = render(side({ noTexture: true }))
    expect(html).not.toContain('Choose…')
    expect(html).not.toContain('Turn 90°')
    expect(html).toContain('class="finish-tile"')
  })

  it('an unset part (a slab edge as the ceiling below) shows its stand-in untextured: "Choose…", not the stand-in’s texture', () => {
    load(wall('w', BRICK))
    const standIn = { ...wallSidePart('w', 'left'), unset: () => true }
    const html = render([{ key: 'left', label: 'Side A', part: standIn }])
    expect(html).toContain('Choose…')
    expect(html).toContain('class="finish-tile"')
    expect(html).not.toContain('Turn 90°')
    expect(html).not.toContain('red_brick')
  })

  it('beyond the cap: "Not drawn" on a texture past the first 16 in id order', () => {
    const walls = Array.from({ length: CATALOG_CAP }, (_, i) => wall(`t${i}`, { id: `a_${String(i).padStart(2, '0')}`, scale: 1, turn: 0 }))
    load(...walls, wall('w', { id: 'zz_last', scale: 1, turn: 0 }))
    expect(render(side())).toContain(`Not drawn: this house uses more than ${CATALOG_CAP} textures`)
    expect(render([{ key: 'left', label: 'Side A', part: wallSidePart('t0', 'left') }])).not.toContain('Not drawn')
  })
})
