import { describe, expect, it, vi } from 'vitest'
import { roomNameHandlers } from './roomNameField'

const field = (value: string) => ({ currentTarget: { value, blur: vi.fn() } })

function setup() {
  const pending = { current: null as string | null }
  const commit = vi.fn()
  return { commit, handlers: roomNameHandlers(pending, commit, () => 'Stored') }
}

describe('room name field (SPEC v22 N1)', () => {
  it('commits a typed name to its own room when the field goes away before Enter or blur (another room selected)', () => {
    const { commit, handlers } = setup()
    handlers.onChange(field('Kitchen'))
    handlers.onUnmount()
    expect(commit).toHaveBeenCalledExactlyOnceWith('Kitchen')
  })

  it('commits once on Enter, and nothing more when the field then goes away', () => {
    const { commit, handlers } = setup()
    handlers.onChange(field('Kitchen'))
    const enter = { key: 'Enter', ...field('Kitchen') }
    handlers.onKeyDown(enter)
    handlers.onUnmount()
    expect(commit).toHaveBeenCalledExactlyOnceWith('Kitchen')
    expect(enter.currentTarget.blur).toHaveBeenCalled()
  })

  it('Escape restores the stored name and drops the typing, so going away commits nothing', () => {
    const { commit, handlers } = setup()
    handlers.onChange(field('Kitchen'))
    const escape = { key: 'Escape', ...field('Kitchen') }
    handlers.onKeyDown(escape)
    expect(escape.currentTarget.value).toBe('Stored')
    handlers.onUnmount()
    expect(commit).not.toHaveBeenCalled()
  })

  it('a field never typed in commits nothing when it goes away', () => {
    const { commit, handlers } = setup()
    handlers.onUnmount()
    expect(commit).not.toHaveBeenCalled()
  })
})
