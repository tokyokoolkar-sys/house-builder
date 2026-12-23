// Atmosphere (SPEC v51 rule 11): On to start, and what this browser keeps of it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ATMOSPHERE_KEY, startAtmosphere, useAtmosphereStore } from './atmosphere'

const now = () => useAtmosphereStore.getState().atmosphere
/** A browser that kept this (null: nothing), or one that blocks its storage. */
function browser(kept: string | null, blocked = false) {
  const store = new Map(kept === null ? [] : [[ATMOSPHERE_KEY, kept]])
  const guard = <T,>(value: T): T => {
    if (blocked) throw new Error('blocked')
    return value
  }
  vi.stubGlobal('localStorage', { getItem: (key: string) => guard(store.get(key) ?? null), setItem: (key: string, value: string) => void guard(store.set(key, value)) })
  return store
}
afterEach(() => {
  vi.unstubAllGlobals()
  useAtmosphereStore.setState({ atmosphere: 'off' })
})

describe('Atmosphere', () => {
  it('is off until the page starts it: the reference renders never do', () => expect(now()).toBe('off'))

  it.each([
    [null, 'on'],
    ['on', 'on'],
    ['off', 'off'],
    ['bogus', 'on'],
  ])('a browser that kept %s starts %s', (kept, starts) => {
    browser(kept)
    startAtmosphere()
    expect(now()).toBe(starts)
  })

  it('is kept when it is changed', () => {
    const store = browser(null)
    useAtmosphereStore.getState().setAtmosphere('on')
    useAtmosphereStore.getState().setAtmosphere('off')
    expect(store.get(ATMOSPHERE_KEY)).toBe('off')
  })

  it('works in a browser that blocks its storage', () => {
    browser(null, true)
    startAtmosphere()
    expect(now()).toBe('on')
    useAtmosphereStore.getState().setAtmosphere('off')
    expect(now()).toBe('off')
  })
})
