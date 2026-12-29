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

describe('one change for several that differ (SPEC v57 rule 25)', () => {
  const [a, b] = [glass({ pattern: 'blocks', block: { w: 0.2, h: 0.1, joint: 0.006 } }), glass({ pattern: 'blocks', tint: 'green', block: { w: 0.2, h: 0.3, joint: 0.01 } })]
  type To = (own: Glass) => Glass
  /** What each control asks of a glass, pressed or typed as its label says. */
  function asked(label: string, value?: number): To {
    let to: To = (own) => own
    const pick = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(pick)
      const { props } = (node ?? {}) as { props?: { label?: string; children?: unknown; onCommit?: (value: number) => void; onClick?: () => void } }
      if (!props) return
      if (props.onCommit && props.label === label) props.onCommit(value!)
      else if (props.onClick && props.children === label) props.onClick()
      else pick(props.children)
    }
    pick(GlassControls({ glass: b, onChange: (_glass, change) => void (to = change) }))
    return to
  }

  it('a width goes to each and leaves each its height and its joint', () => {
    const to = asked('Width', 250)
    expect([to(a).block, to(b).block]).toEqual([{ w: 0.25, h: 0.1, joint: 0.006 }, { w: 0.25, h: 0.3, joint: 0.01 }])
    const square = glass({ pattern: 'blocks', size: 0.2 })
    expect(to(square)).toEqual(square)
  })

  it('Rectangular and Square leave those that are so already', () => {
    expect(asked('Rectangular')(a)).toEqual(a)
    expect(asked('Rectangular')(glass({ pattern: 'blocks', size: 0.2 })).block).toEqual({ w: 0.2, h: 0.2, joint: DEFAULT_JOINT })
    expect(asked('Square')(a)).toEqual(glass({ pattern: 'blocks' }))
  })

  it('says Mixed for the size that differs alone', () => {
    const html = renderToStaticMarkup(<GlassControls glass={b} mixed={new Set(['h'])} onChange={() => {}} />)
    expect(html).toMatch(/aria-label="Height"[^>]*value="Mixed"/)
    expect(html).toMatch(/aria-label="Width"[^>]*value="200 mm"/)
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
