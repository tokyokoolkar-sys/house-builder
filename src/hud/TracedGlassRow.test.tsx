// v35 "Traced glass" (SPEC v35 rule 1): its row in the Sun popover, right under Bounced light, on WebGPU (the renderer is
// stood in for here; the WebGL popover has neither row, see SunButton.test). Greyed while Bounced light is Off, with the
// stored choice kept and shown.
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useBounceStore } from '../core/bounce'
import { useLookStore } from '../core/look'
import { useTracedGlassStore } from '../core/tracedGlass'
import { useUI } from '../core/ui'
import { SunPopover, TracedGlassRow } from './ActionCluster'

vi.mock('../scene/renderer', () => ({ rendererChoice: () => 'webgpu' }))

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useLookStore, useBounceStore, useTracedGlassStore] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}

/** the setting rows' labels, in order */
const rows = (markup: string) => [...markup.matchAll(/<div class="popover-row setting-row"[^>]*><span>([^<]*)<\/span>/g)].map((match) => match[1])
/** each option button of the row: [label, pressed, disabled, title] */
const buttons = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, attributes, label]) => [
    label,
    /aria-pressed="true"/.test(attributes),
    / disabled=""/.test(attributes),
    /title="([^"]*)"/.exec(attributes)?.[1] ?? null,
  ])

beforeEach(() => {
  useUI.setState({ cameraMode: 'orbit' })
  useLookStore.setState({ look: 'new' })
  useBounceStore.setState({ bounce: 'on' })
  useTracedGlassStore.setState({ tracedGlass: 'off' })
})

describe('the Traced glass row', () => {
  it('sits right under Bounced light in the Sun popover', () => {
    expect(rows(html(<SunPopover onClose={() => {}} />))).toEqual(['Atmosphere', 'Bounced light', 'Traced glass', 'Photo textures'])
  })

  it('offers Off and On, Off by default, with Bounced light On', () => {
    const markup = html(<TracedGlassRow />)
    expect(markup).toContain('<span>Traced glass</span>')
    expect(markup).not.toContain('title=')
    expect(buttons(markup)).toEqual([
      ['Off', true, false, null],
      ['On', false, false, null],
    ])
    useTracedGlassStore.setState({ tracedGlass: 'on' })
    expect(buttons(html(<TracedGlassRow />)).map(([label, pressed]) => [label, pressed])).toEqual([
      ['Off', false],
      ['On', true],
    ])
  })

  it('is greyed with "Needs Bounced light" while Bounced light is Off, still showing the stored On, and back as stored with it On', () => {
    useTracedGlassStore.setState({ tracedGlass: 'on' })
    useBounceStore.setState({ bounce: 'off' })
    const markup = html(<TracedGlassRow />)
    expect(markup).toMatch(/<div class="popover-row setting-row" title="Needs Bounced light">/)
    expect(buttons(markup)).toEqual([
      ['Off', false, true, 'Needs Bounced light'],
      ['On', true, true, 'Needs Bounced light'],
    ])
    expect(useTracedGlassStore.getState().tracedGlass).toBe('on')
    useBounceStore.setState({ bounce: 'on' })
    expect(buttons(html(<TracedGlassRow />))).toEqual([
      ['Off', false, false, null],
      ['On', true, false, null],
    ])
  })
})
