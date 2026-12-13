// v24 rules G2 (SPEC v24 24b): the Blocks card's Square and Rectangular choice, and the block fields in millimetres.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import type { Glass } from '../../core/types'
import { DEFAULT_JOINT, metresOf, rectangularOf, squareOf } from './blockChoice'
import { GlassControls } from './GlassControls'

const glass = (patch: Partial<Glass> = {}): Glass => ({ ...DEFAULT_GLASS, ...patch })
const card = (value: Glass): ReactElement => <GlassControls glass={value} onChange={() => {}} />

describe('the Blocks card (SPEC v24 G2)', () => {
  it('offers Square and Rectangular, and Size only while square', () => {
    const square = renderToStaticMarkup(card(glass({ pattern: 'blocks', size: 0.2 })))
    expect(square).toContain('>Square<')
    expect(square).toContain('>Rectangular<')
    expect(square).toContain('>Size<')
    expect(square).not.toContain('>Width<')

    const rectangular = renderToStaticMarkup(card(glass({ pattern: 'blocks', size: 0.2, block: { w: 0.235, h: 0.05, joint: 0.006 } })))
    expect(rectangular).toContain('>Width<')
    expect(rectangular).toContain('>Height<')
    expect(rectangular).toContain('>Joint<')
    expect(rectangular).not.toContain('>Size<')
  })

  it('shows none of these for ribs, hammered or no pattern', () => {
    for (const pattern of ['ribs', 'hammered', 'none'] as const) {
      const markup = renderToStaticMarkup(card(glass({ pattern, block: { w: 0.235, h: 0.05, joint: 0.006 } })))
      for (const label of ['Block', 'Square', 'Rectangular', 'Width', 'Height', 'Joint']) expect(markup).not.toContain(`>${label}<`)
    }
  })
})

describe('the Square and Rectangular choices (SPEC v24 G2)', () => {
  it('Rectangular takes the square size, held to the block limits, with the default joint', () => {
    expect(rectangularOf(glass({ pattern: 'blocks', size: 0.2 })).block).toEqual({ w: 0.2, h: 0.2, joint: DEFAULT_JOINT })
    expect(rectangularOf(glass({ pattern: 'blocks', size: 0.005 })).block).toEqual({ w: 0.02, h: 0.02, joint: 0.006 })
    expect(rectangularOf(glass({ pattern: 'blocks', size: 0.9 })).block).toEqual({ w: 0.4, h: 0.4, joint: 0.006 })
    expect(DEFAULT_JOINT).toBe(0.006)
  })

  it('Square removes the block and keeps the size and the rest', () => {
    const rectangular = rectangularOf(glass({ pattern: 'blocks', size: 0.2, tint: 'green', roughness: 0.1 }))
    const square = squareOf(rectangular)
    expect('block' in square).toBe(false)
    expect(square).toEqual(glass({ pattern: 'blocks', size: 0.2, tint: 'green', roughness: 0.1 }))
    expect(rectangular.block).toBeDefined()
  })

  it('the millimetre fields commit metres, rounded to a micrometre', () => {
    expect(metresOf(235)).toBe(0.235)
    expect(metresOf(6)).toBe(0.006)
    expect(metresOf(0)).toBe(0)
    expect(metresOf(1 / 3)).toBe(0.000333)
  })
})
