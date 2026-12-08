import { describe, expect, it } from 'vitest'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'
import { handleColor } from './handleLook'

describe('handleColor', () => {
  it('is white at rest and pop while hovered or held', () => {
    expect(handleColor(false)).toBe(HANDLE_COLOR)
    expect(handleColor(true)).toBe(COLOR_POP)
  })
})
