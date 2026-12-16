import { describe, expect, it } from 'vitest'
import { HeldCache } from './heldCache'

const counter = () => {
  const disposed: string[] = []
  return { disposed, cache: new HeldCache<{ name: string }>(2, (value) => disposed.push(value.name)) }
}

describe('HeldCache', () => {
  it('gives the same value for a key, made once', () => {
    const { cache } = counter()
    let made = 0
    const a = cache.get('a', () => ({ name: `a${++made}` }))
    expect(cache.get('a', () => ({ name: `a${++made}` }))).toBe(a)
    expect(made).toBe(1)
  })

  it('disposes the least recently used entries past its size', () => {
    const { cache, disposed } = counter()
    cache.get('a', () => ({ name: 'a' }))
    cache.get('b', () => ({ name: 'b' }))
    cache.get('a', () => ({ name: 'a' }))
    cache.get('c', () => ({ name: 'c' }))
    expect(disposed).toEqual(['b'])
    expect(cache.size).toBe(2)
  })

  it('never disposes a held entry, and sweeps it once released', () => {
    const { cache, disposed } = counter()
    const a = cache.get('a', () => ({ name: 'a' }))
    const release = cache.hold(a)
    cache.get('b', () => ({ name: 'b' }))
    cache.get('c', () => ({ name: 'c' }))
    cache.get('d', () => ({ name: 'd' }))
    expect(disposed).toEqual(['b', 'c'])
    expect(cache.has(a)).toBe(true)
    release()
    release()
    cache.get('e', () => ({ name: 'e' }))
    expect(disposed).toEqual(['b', 'c', 'a'])
  })

  it('keeps more than its size while they are all held', () => {
    const { cache, disposed } = counter()
    const releases = ['a', 'b', 'c'].map((name) => cache.hold(cache.get(name, () => ({ name }))))
    expect(cache.size).toBe(3)
    expect(disposed).toEqual([])
    releases[1]()
    expect(disposed).toEqual(['b'])
  })

  it('ignores holding a value it does not keep', () => {
    const { cache } = counter()
    expect(() => cache.hold({ name: 'x' })()).not.toThrow()
  })
})
