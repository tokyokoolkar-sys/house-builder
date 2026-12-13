// The look (SPEC v21 rule 1): which look a page starts with, what Plan and Elevation draw, and where the choice is kept.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectiveLook, LOOK_KEY, otherLook, startingLook } from './look'

describe('startingLook', () => {
  it('the URL beats the stored look, for this page load', () => {
    expect(startingLook('?look=new', 'classic')).toBe('new')
    expect(startingLook('?look=classic', 'new')).toBe('classic')
  })

  it('the stored look beats the default', () => {
    expect(startingLook('', 'new')).toBe('new')
  })

  it('is Classic by default, and a value that is neither look is ignored', () => {
    expect(startingLook('', null)).toBe('classic')
    expect(startingLook('?look=pink', 'bogus')).toBe('classic')
    expect(startingLook('?fps', undefined)).toBe('classic')
  })
})

describe('effectiveLook', () => {
  it('draws Classic in Plan and Elevation, whatever is chosen', () => {
    expect(effectiveLook('new', 'plan')).toBe('classic')
    expect(effectiveLook('new', 'elevation')).toBe('classic')
  })

  it('draws the chosen look in Orbit and Walk', () => {
    expect(effectiveLook('new', 'orbit')).toBe('new')
    expect(effectiveLook('new', 'walk')).toBe('new')
    expect(effectiveLook('classic', 'orbit')).toBe('classic')
  })

  it('the switch flips between the two looks', () => {
    expect(otherLook('classic')).toBe('new')
    expect(otherLook('new')).toBe('classic')
  })
})

describe('the stored look', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is read when the page starts, and written under its own key only', async () => {
    const storage = fakeStorage({ [LOOK_KEY]: 'new' })
    vi.stubGlobal('localStorage', storage)
    vi.stubGlobal('location', { search: '' })
    vi.resetModules()
    const { useLookStore } = await import('./look')
    expect(useLookStore.getState().look).toBe('new')
    useLookStore.getState().setLook('classic')
    expect(useLookStore.getState().look).toBe('classic')
    expect(storage.setItem).toHaveBeenCalledWith('house-builder:look', 'classic')
    expect(storage.setItem.mock.calls.every(([key]) => key === 'house-builder:look')).toBe(true)
  })

  it('a URL look wins over the stored one', async () => {
    vi.stubGlobal('localStorage', fakeStorage({ [LOOK_KEY]: 'new' }))
    vi.stubGlobal('location', { search: '?look=classic' })
    vi.resetModules()
    const { useLookStore } = await import('./look')
    expect(useLookStore.getState().look).toBe('classic')
  })

  it('a storage that throws leaves Classic, and the switch still changes the look for the page', async () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    vi.stubGlobal('location', { search: '' })
    vi.resetModules()
    const { useLookStore } = await import('./look')
    expect(useLookStore.getState().look).toBe('classic')
    expect(() => useLookStore.getState().setLook('new')).not.toThrow()
    expect(useLookStore.getState().look).toBe('new')
  })
})

function fakeStorage(initial: Record<string, string>) {
  const values = { ...initial }
  return {
    getItem: vi.fn((key: string) => values[key] ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values[key] = value
    }),
  }
}
