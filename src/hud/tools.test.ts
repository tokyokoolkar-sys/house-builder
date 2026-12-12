import { describe, expect, it } from 'vitest'
import { tools } from './tools'

describe('tools', () => {
  it('lists Measure after Shape, the last tool of the toolbar', () => {
    const ids = tools.map((tool) => tool.id)
    expect(ids.slice(-2)).toEqual(['shape', 'measure'])
  })
})
