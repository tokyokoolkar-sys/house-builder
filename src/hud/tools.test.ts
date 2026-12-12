import { describe, expect, it } from 'vitest'
import { tools } from './tools'

describe('tools', () => {
  // v15: the railing tool comes after Shape and before Measure, which stays last.
  it('lists Measure last, after Shape and the railing tool', () => {
    const ids = tools.map((tool) => tool.id)
    expect(ids.slice(-3)).toEqual(['shape', 'railing', 'measure'])
  })
})
