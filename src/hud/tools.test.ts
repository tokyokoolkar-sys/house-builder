import { describe, expect, it } from 'vitest'
import { tools } from './tools'

describe('tools', () => {
  // v15: the railing tool comes after Shape and before Measure, which stays last. v18: Furniture comes before Measure.
  it('lists Measure last, after Shape, the railing tool and the furniture tool', () => {
    const ids = tools.map((tool) => tool.id)
    expect(ids.slice(-4)).toEqual(['shape', 'railing', 'furniture', 'measure'])
  })

  it('has thirteen buttons (v18)', () => {
    expect(tools).toHaveLength(13)
  })
})
