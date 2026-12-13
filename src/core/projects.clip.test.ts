// A project name typed past its limit is clipped by characters, not code units (v26 small, item 2).
import { describe, expect, it } from 'vitest'
import { cleanName, PROJECT_NAME_MAX } from './projects'

describe('a project name clips by characters', () => {
  it('keeps a whole emoji that ends the last allowed character', () => {
    expect(cleanName('a'.repeat(PROJECT_NAME_MAX - 1) + '\u{1F600}')).toBe('a'.repeat(PROJECT_NAME_MAX - 1) + '\u{1F600}')
  })

  it('drops an emoji that would come after the limit', () => {
    expect(cleanName('a'.repeat(PROJECT_NAME_MAX) + '\u{1F600}')).toBe('a'.repeat(PROJECT_NAME_MAX))
  })
})
