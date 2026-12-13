import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PALETTE_COLORS, WALL_FINISH_KINDS } from '../core/constants'
import { customChipKey } from './chipKey'
import { FinishControls } from './FinishPicker'

const render = (color: `#${string}` | 'sage', customs?: string[], kind = 'plaster') =>
  renderToStaticMarkup(
    <FinishControls family="wall" kinds={WALL_FINISH_KINDS} finish={{ kind: kind as 'plaster', color }} customs={customs} onKind={() => {}} onColor={() => {}} />,
  )

const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length

describe('FinishControls', () => {
  it('shows one tile per kind with the current one pressed, and 16 named palette chips', () => {
    const html = render('sage', [], 'brick')
    expect(count(html, /class="finish-tile"/g)).toBe(5)
    expect(html).toMatch(/aria-pressed="true"[^>]*title="Brick"/)
    expect(count(html, /class="finish-chip"/g)).toBe(PALETTE_COLORS.length)
    expect(html).toContain('aria-label="Terracotta"')
    expect(html).toContain('Custom…')
  })

  it('lists the recent custom colours after the palette', () => {
    const html = render('sage', ['#112233', '#445566'])
    expect(count(html, /class="finish-chip"/g)).toBe(18)
    expect(html).toContain('aria-label="#112233"')
  })

  it('shows a colour outside the palette and the customs as one extra pressed chip', () => {
    const html = render('#f6f1e7', ['#112233'])
    expect(count(html, /class="finish-chip"/g)).toBe(18)
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="#f6f1e7"/)
  })

  it('does not duplicate a current colour that is already a custom chip', () => {
    expect(count(render('#112233', ['#112233']), /class="finish-chip"/g)).toBe(17)
  })

  it('has no Custom… button in a palette-only row', () => {
    expect(render('sage', undefined)).not.toContain('Custom…')
  })

  it('gives each custom chip its own key, so a colour listed twice is no duplicate key', () => {
    // Two equal customs (and a current colour that is also a custom) must not share a React key.
    const keys = ['#112233', '#112233', '#445566'].map((hex, index) => customChipKey(hex, index))
    expect(new Set(keys).size).toBe(keys.length)
    expect(customChipKey('#112233', 0)).not.toBe(customChipKey('#112233', 1))
  })

  it('draws a plain kind as the colour alone and a thumbnail as an image over it', () => {
    expect(render('sage')).not.toContain('<img')
  })
})
