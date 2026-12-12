import { describe, expect, it } from 'vitest'
import { tools } from './tools'

describe('tools', () => {
  // v15: the railing tool comes after Shape and before Measure, which stays last. v18: Furniture comes before Measure.
  // v19: Site comes after Furniture.
  it('lists Measure last, after Shape, the railing tool, the furniture tool and the site tool', () => {
    const ids = tools.map((tool) => tool.id)
    expect(ids.slice(-5)).toEqual(['shape', 'railing', 'furniture', 'site', 'measure'])
  })

  it('has fourteen buttons (v19)', () => {
    expect(tools).toHaveLength(14)
  })

  it('gives the site tool the key O, which no other tool has', () => {
    expect(tools.find((tool) => tool.id === 'site')).toMatchObject({ label: 'Site', hotkey: 'O' })
    expect(tools.filter((tool) => tool.hotkey === 'O')).toHaveLength(1)
  })
})
