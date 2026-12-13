// v21: the pane buttons past what fits a narrow window are disabled (SPEC v21 rule P1).
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'
import { SpecControls } from './SpecControls'

/** The card's pane buttons, across first then down: each one's count and whether it is disabled. */
function paneButtons(spec: OpeningSpec) {
  const markup = renderToStaticMarkup(<SpecControls spec={spec} onPreset={() => {}} onChange={() => {}} />)
  return [...markup.matchAll(/<button([^>]*)>(\d+)<\/button>/g)].map(([, attrs, count]) => ({
    count: Number(count),
    disabled: / disabled=""/.test(attrs),
  }))
}

const glass = (width: number): OpeningSpec => ({ ...OPENING_PRESETS.windowSmall, fill: 'glass', width, height: 1.6, panes: { across: 1, down: 1 } })

describe('SpecControls pane buttons', () => {
  it('disables the across buttons past what fits a 0.3 m window, and keeps 1 to 4', () => {
    const across = paneButtons(glass(0.3)).slice(0, 12)
    expect(across.filter((b) => !b.disabled).map((b) => b.count)).toEqual([1, 2, 3, 4])
    expect(across.filter((b) => b.disabled).map((b) => b.count)).toEqual([5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('enables every across button on a 3 m window', () => {
    const across = paneButtons(glass(3)).slice(0, 12)
    expect(across.some((b) => b.disabled)).toBe(false)
  })
})
