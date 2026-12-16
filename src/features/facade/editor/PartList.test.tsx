// v36 fix: Save cell and Place cell scroll their list into view when it opens. Chrome (156 on) returns a Promise from
// scrollIntoView; an effect that hands that back gives React a "clean-up" that is no function, and closing the list
// blanked the whole app. The scroll goes through scrollShown, which returns nothing whatever the browser returns.
import { describe, expect, it } from 'vitest'
import { scrollShown } from './editorView'

describe('scrollShown', () => {
  it('returns nothing when scrollIntoView returns a Promise, as Chrome does', () => {
    let asked: unknown = null
    const element = {
      scrollIntoView: (options: unknown) => {
        asked = options
        return Promise.resolve()
      },
    }
    expect(scrollShown(element as unknown as Element)).toBeUndefined()
    expect(asked).toEqual({ block: 'nearest' })
  })

  it('does nothing without an element, or where scrollIntoView is missing (no DOM in tests)', () => {
    expect(scrollShown(null)).toBeUndefined()
    expect(scrollShown({} as Element)).toBeUndefined()
  })
})
