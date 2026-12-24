// v45 (SPEC v45 D2), v53 (SPEC v53 rule 20): the Clay setting starts from what this browser stored, else On.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLAY_KEY, startingClay } from './clay'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

/** The setting of a page opened in a browser that holds `kept`, and what it keeps from then on. */
async function opened(kept: Record<string, string>) {
  const store = new Map(Object.entries(kept))
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) })
  vi.resetModules()
  const { useClayStore } = await import('./clay')
  return { store, clay: () => useClayStore.getState().clay, setClay: useClayStore.getState().setClay }
}

describe('startingClay', () => {
  it('is the stored setting when it is one, else On', () => {
    expect(startingClay('on')).toBe('on')
    expect(startingClay('off')).toBe('off')
    for (const stored of [null, undefined, 'clay', 1, true]) expect(startingClay(stored)).toBe('on')
  })

  it('is not read from where v45 kept it, so everyone starts in clay', async () => {
    const page = await opened({ 'house-builder:clay': 'off' })
    expect(page.clay()).toBe('on')
    page.setClay('off')
    expect(Object.fromEntries(page.store)).toEqual({ 'house-builder:clay': 'off', [CLAY_KEY]: 'off' })
    expect((await opened(Object.fromEntries(page.store))).clay()).toBe('off')
  })
})
