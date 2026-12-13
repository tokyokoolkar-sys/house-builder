// v24d (SPEC v24 F2): the Floor tool's finish tiles offer glass under their own heading; the room card and the paint
// brush do not.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FLOOR_FINISH_KINDS, GLASS_FLOOR_KINDS, GROUND_FINISH_KINDS } from '../../core/constants'
import { KindTiles } from './FloorControls'

const html = renderToStaticMarkup(<KindTiles value="oak" onChange={() => {}} />)
const count = (pattern: RegExp) => (html.match(pattern) ?? []).length

describe('the Floor tool offers glass (SPEC v24 F2)', () => {
  it('shows a Glass group with one glass tile, after Ground', () => {
    expect(GLASS_FLOOR_KINDS).toEqual(['glass'])
    expect(html).toContain('>Glass<')
    expect(count(/class="finish-tile"/g)).toBe(FLOOR_FINISH_KINDS.length + GROUND_FINISH_KINDS.length + 1)
    expect(html).toMatch(/class="finish-tile"[^>]*title="Glass"/)
    expect(html.indexOf('>Glass<')).toBeGreaterThan(html.indexOf('>Ground<'))
  })

  it('keeps glass out of the kinds of a room and a paint brush', () => {
    expect(FLOOR_FINISH_KINDS).not.toContain('glass')
    expect(GROUND_FINISH_KINDS).not.toContain('glass')
  })
})
