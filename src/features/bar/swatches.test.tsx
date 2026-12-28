// v55 (SPEC v55 rule 44): the round swatch of a colour in the bar.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Stair } from '../../core/types'
import { finishThumbnail } from '../finishes/thumbnails'
import { SelectionBar } from './SelectionBar'
import { barHouse, markup, open } from './testBar'

vi.mock('../finishes/thumbnails', async (original) => ({ ...(await original<typeof import('../finishes/thumbnails')>()), finishThumbnail: vi.fn(() => '') }))

/** The first swatch of a stair with this finish. */
function swatch(finish: Partial<Stair['finish']>): string {
  open(barHouse({ stair: { finish: { kind: 'wood', color: '#b98a5e', ...finish } } }), { kind: 'stair', id: 's' })
  return /<span class="bar-swatch".*?<\/span>/.exec(markup(<SelectionBar />))![0]
}

afterEach(() => vi.mocked(finishThumbnail).mockReset().mockReturnValue(''))

describe('a swatch in the bar', () => {
  it('has a pattern as its background, over its colour, the address in quotes', () => {
    vi.mocked(finishThumbnail).mockReturnValue('data:image/png;base64,AB(C)=')
    const html = swatch({})
    expect(html).toContain('background-color:#b98a5e')
    expect(html.replaceAll('&quot;', '"')).toContain('background-image:url("data:image/png;base64,AB(C)=")')
    expect(html).not.toContain('<img')
  })

  it('is its colour alone while the pattern is not made, and where it has none', () => {
    const html = swatch({})
    expect(html).toContain('background-color:#b98a5e')
    expect(html).not.toMatch(/background-image|<img/)
  })

  it('has a texture as a picture over it, which its ring does not show through', () => {
    vi.mocked(finishThumbnail).mockReturnValue('data:image/png;base64,ABC=')
    const html = swatch({ texture: { id: 'Oak 1' } as Stair['finish']['texture'] })
    expect(html).toMatch(/<img src="[^"]*Oak%201/)
    expect(html).not.toContain('background-image')
  })

  it('blends nothing with what is under it: that wants a shader of the browser\'s own at the first press', () => {
    expect(readFileSync('src/features/bar/bar.css', 'utf8')).not.toContain('mix-blend-mode')
  })
})
