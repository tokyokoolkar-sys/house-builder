// Bounced light (SPEC v29): which setting a page starts with, and where the choice is kept.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BOUNCE_KEY, startingBounce } from './bounce'

describe('startingBounce', () => {
  it('is Off by default, and a value that is neither setting is ignored', () => {
    expect(startingBounce('', null)).toBe('off')
    expect(startingBounce('?ddgi=2', 'bogus')).toBe('off')
    expect(startingBounce('?fps', undefined)).toBe('off')
  })

  it('the stored setting beats the default', () => {
    expect(startingBounce('', 'on')).toBe('on')
    expect(startingBounce('', 'off')).toBe('off')
  })

  it('?ddgi=1 turns it on and ?ddgi=0 off for this page load, whatever is stored', () => {
    expect(startingBounce('?ddgi=1', 'off')).toBe('on')
    expect(startingBounce('?ddgi=1', null)).toBe('on')
    expect(startingBounce('?ddgi=0', 'on')).toBe('off')
  })
})

/** A localStorage that keeps what it is given, or throws on every call. */
function fakeStorage(throws = false) {
  const kept = new Map<string, string>()
  const fail = () => {
    throw new Error('blocked')
  }
  return {
    kept,
    getItem: (key: string) => (throws ? fail() : (kept.get(key) ?? null)),
    setItem: (key: string, value: string) => (throws ? fail() : void kept.set(key, value)),
  }
}

/** The store as a page load with this address and storage would make it. */
async function freshStore(search: string, storage: ReturnType<typeof fakeStorage>) {
  vi.stubGlobal('location', { search })
  vi.stubGlobal('localStorage', storage)
  vi.resetModules()
  return (await import('./bounce')).useBounceStore
}

describe('the bounce store', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts from the stored setting and keeps a change under its own key', async () => {
    const storage = fakeStorage()
    storage.kept.set(BOUNCE_KEY, 'on')
    const store = await freshStore('', storage)
    expect(store.getState().bounce).toBe('on')
    store.getState().setBounce('off')
    expect(store.getState().bounce).toBe('off')
    expect(storage.kept.get(BOUNCE_KEY)).toBe('off')
  })

  it('does not store what ?ddgi= asked for', async () => {
    const storage = fakeStorage()
    const store = await freshStore('?ddgi=1', storage)
    expect(store.getState().bounce).toBe('on')
    expect(storage.kept.has(BOUNCE_KEY)).toBe(false)
  })

  it('a blocked localStorage leaves it Off and still lets it change for the page', async () => {
    const store = await freshStore('', fakeStorage(true))
    expect(store.getState().bounce).toBe('off')
    store.getState().setBounce('on')
    expect(store.getState().bounce).toBe('on')
  })
})
