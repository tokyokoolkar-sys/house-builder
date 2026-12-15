// Traced glass (SPEC v35 rule 1): which setting a page starts with, where the choice is kept, and when it acts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startingTracedGlass, tracedGlassActs, TRACED_GLASS_KEY } from './tracedGlass'

describe('startingTracedGlass', () => {
  it('is Off by default, and a value that is neither setting is ignored', () => {
    expect(startingTracedGlass('', null)).toBe('off')
    expect(startingTracedGlass('?rtglass=2', 'bogus')).toBe('off')
    expect(startingTracedGlass('?ddgi=1', undefined)).toBe('off')
  })

  it('the stored setting beats the default', () => {
    expect(startingTracedGlass('', 'on')).toBe('on')
    expect(startingTracedGlass('', 'off')).toBe('off')
  })

  it('?rtglass=1 turns it on and ?rtglass=0 off for this page load, whatever is stored', () => {
    expect(startingTracedGlass('?rtglass=1', 'off')).toBe('on')
    expect(startingTracedGlass('?rtglass=1', null)).toBe('on')
    expect(startingTracedGlass('?rtglass=0', 'on')).toBe('off')
  })
})

describe('tracedGlassActs', () => {
  it('acts only when On with Bounced light On, the New look and WebGPU', () => {
    expect(tracedGlassActs('on', 'on', 'new', true)).toBe(true)
    expect(tracedGlassActs('off', 'on', 'new', true)).toBe(false)
    expect(tracedGlassActs('on', 'off', 'new', true)).toBe(false)
    expect(tracedGlassActs('on', 'on', 'classic', true)).toBe(false)
    expect(tracedGlassActs('on', 'on', 'new', false)).toBe(false)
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
  return (await import('./tracedGlass')).useTracedGlassStore
}

describe('the traced glass store', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts from the stored setting and keeps a change under its own key', async () => {
    const storage = fakeStorage()
    storage.kept.set(TRACED_GLASS_KEY, 'on')
    const store = await freshStore('', storage)
    expect(store.getState().tracedGlass).toBe('on')
    store.getState().setTracedGlass('off')
    expect(store.getState().tracedGlass).toBe('off')
    expect(storage.kept.get(TRACED_GLASS_KEY)).toBe('off')
  })

  it('does not store what ?rtglass= asked for', async () => {
    const storage = fakeStorage()
    const store = await freshStore('?rtglass=1', storage)
    expect(store.getState().tracedGlass).toBe('on')
    expect(storage.kept.has(TRACED_GLASS_KEY)).toBe(false)
  })

  it('a blocked localStorage leaves it Off and still lets it change for the page', async () => {
    const store = await freshStore('', fakeStorage(true))
    expect(store.getState().tracedGlass).toBe('off')
    store.getState().setTracedGlass('on')
    expect(store.getState().tracedGlass).toBe('on')
  })
})
