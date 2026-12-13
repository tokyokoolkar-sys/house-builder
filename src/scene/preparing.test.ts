import { afterEach, describe, expect, it } from 'vitest'
import { setPreparing, usePreparing } from './preparing'

describe('usePreparing', () => {
  afterEach(() => setPreparing(false))

  it('starts not preparing', () => {
    expect(usePreparing.getState().preparing).toBe(false)
  })

  it('is set and cleared', () => {
    setPreparing(true)
    expect(usePreparing.getState().preparing).toBe(true)
    setPreparing(false)
    expect(usePreparing.getState().preparing).toBe(false)
  })
})
