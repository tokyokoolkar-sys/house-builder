// The look (SPEC v21 rule 1): which look a page starts with, what Plan and Elevation draw, and where the choice is kept.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentLook, effectiveLook, LOOK_KEY, type Look, onLookChange, otherLook, startingLook, useLookStore } from './look'
import { useUI } from './ui'

describe('startingLook', () => {
  it('the URL beats the stored look, for this page load', () => {
    expect(startingLook('?look=new', 'classic')).toBe('new')
    expect(startingLook('?look=classic', 'new')).toBe('classic')
  })

  it('the stored look beats the default', () => {
    expect(startingLook('', 'new')).toBe('new')
  })

  it('is New by default (v51), and a value that is neither look is ignored', () => {
    expect(startingLook('', null)).toBe('new')
    expect(startingLook('?look=pink', 'bogus')).toBe('new')
    expect(startingLook('?fps', undefined)).toBe('new')
  })

  it('is Classic by default on a device used by touch alone, whose own choice still counts', () => {
    expect(startingLook('', null, true)).toBe('classic')
    expect(startingLook('', 'new', true)).toBe('new')
    expect(startingLook('?look=new', null, true)).toBe('new')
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

describe('currentLook and onLookChange', () => {
  beforeEach(() => {
    useLookStore.setState({ look: 'classic' })
    useUI.setState({ cameraMode: 'orbit' })
  })

  afterEach(() => {
    useLookStore.setState({ look: 'classic' })
    useUI.setState({ cameraMode: 'orbit' })
  })

  it('currentLook is the chosen look, Classic in Plan and Elevation', () => {
    useLookStore.setState({ look: 'new' })
    expect(currentLook()).toBe('new')
    useUI.setState({ cameraMode: 'plan' })
    expect(currentLook()).toBe('classic')
  })

  it('calls the listener once per change of the drawn look, and not on other store updates', () => {
    const seen: Look[] = []
    const stop = onLookChange((look) => seen.push(look))
    useUI.setState({ selected: [] })
    useLookStore.setState({ look: 'new' })
    useLookStore.getState().setLook('new')
    useUI.setState({ cameraMode: 'plan' })
    useUI.setState({ cameraMode: 'elevation' })
    useUI.setState({ cameraMode: 'orbit' })
    expect(seen).toEqual(['new', 'classic', 'new'])
    stop()
    useLookStore.setState({ look: 'classic' })
    expect(seen).toEqual(['new', 'classic', 'new'])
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

  it('a storage that throws leaves New, and the switch still changes the look for the page', async () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    vi.stubGlobal('location', { search: '' })
    vi.resetModules()
    const { useLookStore } = await import('./look')
    expect(useLookStore.getState().look).toBe('new')
    expect(() => useLookStore.getState().setLook('classic')).not.toThrow()
    expect(useLookStore.getState().look).toBe('classic')
  })
})

describe('a browser that has chosen no look', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it.each([
    ['a phone', ['(any-pointer: coarse)'], 'classic'],
    ['a laptop with a touch screen', ['(any-pointer: coarse)', '(any-pointer: fine)'], 'new'],
    ['a computer', ['(any-pointer: fine)'], 'new'],
  ])('%s', async (_, has, look) => {
    vi.stubGlobal('localStorage', fakeStorage({}))
    vi.stubGlobal('location', { search: '' })
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: has.includes(query) }))
    vi.resetModules()
    const { useLookStore } = await import('./look')
    expect(useLookStore.getState().look).toBe(look)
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
