// Photo textures (SPEC v31 rule 1): which setting a page starts with, and where the choice is kept.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHOTO_KEY, startingPhoto } from './photo'

describe('startingPhoto', () => {
  it('is Off by default, and a value that is neither setting is ignored', () => {
    expect(startingPhoto('', null)).toBe('off')
    expect(startingPhoto('?photo=2', 'bogus')).toBe('off')
    expect(startingPhoto('?photo', undefined)).toBe('off')
    expect(startingPhoto('?ddgi=1', undefined)).toBe('off')
  })

  it('the stored setting beats the default', () => {
    expect(startingPhoto('', 'on')).toBe('on')
    expect(startingPhoto('', 'off')).toBe('off')
  })

  it('?photo=1 turns it on and ?photo=0 off for this page load, whatever is stored', () => {
    expect(startingPhoto('?photo=1', 'off')).toBe('on')
    expect(startingPhoto('?photo=1', null)).toBe('on')
    expect(startingPhoto('?photo=0', 'on')).toBe('off')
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
  return (await import('./photo')).usePhotoStore
}

describe('the photo store', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('starts from the stored setting and keeps a change under its own key', async () => {
    const storage = fakeStorage()
    storage.kept.set(PHOTO_KEY, 'on')
    const store = await freshStore('', storage)
    expect(store.getState().photo).toBe('on')
    store.getState().setPhoto('off')
    expect(store.getState().photo).toBe('off')
    expect(storage.kept.get(PHOTO_KEY)).toBe('off')
  })

  it('does not store what ?photo= asked for', async () => {
    const storage = fakeStorage()
    const store = await freshStore('?photo=1', storage)
    expect(store.getState().photo).toBe('on')
    expect(storage.kept.has(PHOTO_KEY)).toBe(false)
  })

  it('a blocked localStorage leaves it Off and still lets it change for the page', async () => {
    const store = await freshStore('', fakeStorage(true))
    expect(store.getState().photo).toBe('off')
    store.getState().setPhoto('on')
    expect(store.getState().photo).toBe('on')
  })
})
