// v47 (SPEC v47 rules 13-14): the "Hex tiling" rows. The tests read the markup (the repo's tests run in node, with no DOM
// to click); what a press does is hexEdit.test.ts's.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import list from '../catalog/catalog.json'
import type { CatalogEntry } from '../catalog/catalogList'
import type { TextureTarget } from '../catalog/textureChooser'
import { TextureControls } from '../catalog/TextureRow'
import { StreetRows } from '../site/SiteOptions'
import type { CatalogTexture } from '../../core/types'

const held = vi.hoisted(() => ({ list: null as ReadonlyMap<string, unknown> | null }))
vi.mock('../catalog/useCatalogList', () => ({ useCatalogList: () => held.list }))

const LIST = new Map((list as CatalogEntry[]).map((entry) => [entry.id, entry]))
const TARGET: TextureTarget = { family: null, current: { get: () => undefined, subscribe: () => () => {} }, pick: () => 'picked', warm: false }
const noop = () => {}

function row(texture: CatalogTexture): string {
  return renderToStaticMarkup(<TextureControls texture={texture} target={TARGET} onScale={noop} onTurn={noop} onHex={noop} onRemove={noop} />)
}
/** the pressed button's label in the Hex tiling row, or null with no row */
function pressed(markup: string): string | null {
  const at = markup.indexOf('Hex tiling')
  if (at < 0) return null
  return /aria-pressed="true">(\w+)<\/button>/.exec(markup.slice(at))?.[1] ?? null
}

beforeEach(() => {
  held.list = LIST
})

describe('the texture card and the brush card: Hex tiling Off | On (SPEC v47 rule 13)', () => {
  it('shows what the surface draws: on for a stochastic texture, off for one laid in units', () => {
    expect(pressed(row({ id: 'cracked_concrete', scale: 1, turn: 0 }))).toBe('On')
    expect(pressed(row({ id: 'red_brick', scale: 1, turn: 0 }))).toBe('Off')
  })

  it('a flipped switch shows as set, either way', () => {
    expect(pressed(row({ id: 'cracked_concrete', scale: 1, turn: 0, hex: false }))).toBe('Off')
    expect(pressed(row({ id: 'red_brick', scale: 1, turn: 0, hex: true }))).toBe('On')
  })

  it('sits under Scale and above Turn 90°', () => {
    const markup = row({ id: 'cracked_concrete', scale: 1, turn: 0 })
    expect(markup.indexOf('aria-label="Scale"')).toBeLessThan(markup.indexOf('Hex tiling'))
    expect(markup.indexOf('Hex tiling')).toBeLessThan(markup.indexOf('Turn 90°'))
  })

  it('no row before the list is here, or for an id the list does not hold', () => {
    expect(pressed(row({ id: 'not_in_the_list', scale: 1, turn: 0 }))).toBeNull()
    held.list = null
    expect(pressed(row({ id: 'cracked_concrete', scale: 1, turn: 0 }))).toBeNull()
  })
})

describe('the Site card: Hex tiling for the street (SPEC v47 rule 14)', () => {
  it('on by default, after Street style; off once set false', () => {
    const on = renderToStaticMarkup(<StreetRows context={{ streets: ['top'], seed: 1, wind: 225 }} />)
    expect(pressed(on)).toBe('On')
    expect(on.indexOf('Street style')).toBeLessThan(on.indexOf('Hex tiling'))
    expect(on.indexOf('Hex tiling')).toBeLessThan(on.indexOf('Neighbours'))
    expect(pressed(renderToStaticMarkup(<StreetRows context={{ streets: ['top'], seed: 1, wind: 225, hex: false }} />))).toBe('Off')
  })

  it('no row without a street', () => {
    expect(pressed(renderToStaticMarkup(<StreetRows context={undefined} />))).toBeNull()
  })
})
