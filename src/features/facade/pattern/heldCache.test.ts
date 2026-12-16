import type { MeshStandardMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { HeldCache, settleHeldCaches } from './heldCache'
import { holdPartGeometry, PART_GEOMETRY_MAX, partGeometry } from './partGeometry'
import { followBase, holdPatternMaterial, patternMaterial } from './patternMaterials'
import { part } from './patternTestKit'

const counter = (max = 2) => {
  const disposed: string[] = []
  return { disposed, cache: new HeldCache<{ name: string }>(max, (value) => disposed.push(value.name)) }
}
const make = (name: string) => () => ({ name })
/** A whole settle passing with nobody using anything: the generation moves on twice. */
const settled = () => {
  settleHeldCaches()
  settleHeldCaches()
}

describe('HeldCache', () => {
  it('gives the same value for a key, made once', () => {
    const { cache } = counter()
    let made = 0
    const a = cache.get('a', () => ({ name: `a${++made}` }))
    expect(cache.get('a', () => ({ name: `a${++made}` }))).toBe(a)
    expect(made).toBe(1)
  })

  it('disposes the least recently used entries past its size once they have gone a whole settle unused', () => {
    const { cache, disposed } = counter()
    cache.get('a', make('a'))
    cache.get('b', make('b'))
    cache.get('a', make('a'))
    cache.get('c', make('c'))
    expect(disposed).toEqual([])
    settled()
    expect(disposed).toEqual(['b'])
    expect(cache.size).toBe(2)
  })

  it('never disposes a held entry, and sweeps it a whole settle after its release', () => {
    const { cache, disposed } = counter()
    const a = cache.get('a', make('a'))
    const release = cache.hold(a)
    for (const name of ['b', 'c', 'd']) cache.get(name, make(name))
    settled()
    expect(disposed).toEqual(['b', 'c'])
    expect(cache.has(a)).toBe(true)
    release()
    release()
    // d has gone a whole settle unused: it goes now; a was let go just now, so it waits.
    cache.get('e', make('e'))
    cache.get('f', make('f'))
    expect(disposed).toEqual(['b', 'c', 'd'])
    expect(cache.has(a)).toBe(true)
    settled()
    expect(disposed).toEqual(['b', 'c', 'd', 'a'])
  })

  it('keeps more than its size while they are all held', () => {
    const { cache, disposed } = counter()
    const releases = ['a', 'b', 'c'].map((name) => cache.hold(cache.get(name, make(name))))
    settled()
    expect(cache.size).toBe(3)
    expect(disposed).toEqual([])
    releases[1]()
    settled()
    expect(disposed).toEqual(['b'])
  })

  it('ignores holding a value it never made', () => {
    const { cache } = counter()
    expect(() => cache.hold({ name: 'x' })()).not.toThrow()
  })

  it('A: a value asked for in a render is not disposed by a later get in the same render, before its effect holds it', () => {
    const { cache, disposed } = counter(4)
    for (let i = 0; i < 4; i++) cache.hold(cache.get(`h${i}`, make(`h${i}`)))
    const a = cache.get('a', make('a'))
    cache.get('b', make('b'))
    const release = cache.hold(a)
    expect(cache.has(a)).toBe(true)
    release()
    expect(disposed).not.toContain('a')
  })

  it('B: StrictMode’s release then hold leaves a mounted entry alive', () => {
    const { cache, disposed } = counter(4)
    for (let i = 0; i < 4; i++) cache.hold(cache.get(`h${i}`, make(`h${i}`)))
    const a = cache.get('a', make('a'))
    const mount = cache.hold(a)
    settled()
    mount()
    cache.hold(a)
    settled()
    expect(disposed).not.toContain('a')
    expect(cache.has(a)).toBe(true)
  })

  it('I: a first render’s burst past its size keeps every value until the meshes hold them', () => {
    const { cache, disposed } = counter(64)
    const first = cache.get('k0', make('k0'))
    for (let i = 1; i < 66; i++) cache.get(`k${i}`, make(`k${i}`))
    cache.hold(first)
    expect(disposed).toEqual([])
    expect(cache.has(first)).toBe(true)
    // Those nobody held go once a whole settle has passed, oldest first.
    settled()
    expect(disposed).toEqual(['k1', 'k2'])
    expect(cache.size).toBe(64)
  })

  it('takes back a value held after it was swept, rather than ignoring the hold', () => {
    const { cache, disposed } = counter(1)
    const a = cache.get('a', make('a'))
    cache.get('b', make('b'))
    settled()
    expect(disposed).toEqual(['a'])
    cache.hold(a)
    expect(cache.has(a)).toBe(true)
    expect(cache.readopted).toBe(1)
    settled()
    expect(cache.has(a)).toBe(true)
  })
})

describe('HeldCache under the pattern’s own caches', () => {
  it('C: with every slot held, a face mounting two new shapes keeps both until they are held', () => {
    const held = Array.from({ length: PART_GEOMETRY_MAX }, (_, i) => holdPartGeometry(partGeometry(part({ sx: 0.1 + i * 0.001 }))))
    const a = partGeometry(part({ sx: 0.9 }))
    let disposed = false
    a.addEventListener('dispose', () => void (disposed = true))
    partGeometry(part({ sx: 0.91 }))
    const release = holdPartGeometry(a)
    expect(disposed).toBe(false)
    expect(partGeometry(part({ sx: 0.9 }))).toBe(a)
    settled()
    expect(disposed).toBe(false)
    for (const one of [release, ...held]) one()
  })

  it('J: a sheet variant asked for before 65 others still follows its shared material and keeps its holes', () => {
    const material = { kind: 'aluminium', color: '#ffffff' } as const
    const sheet = (pitch: number) => ({ kind: 'holes', shape: 'round', pitch, open: 0.5 }) as const
    const first = patternMaterial(material, 'classic', { sheet: sheet(0.01) }) as MeshStandardMaterial
    for (let i = 1; i < 66; i++) patternMaterial(material, 'classic', { sheet: sheet(0.01 + i * 0.001) })
    const base = patternMaterial(material, 'classic') as MeshStandardMaterial
    const colour = base.color.clone()
    try {
      base.color.setRGB(0.2, 0.2, 0.2)
      followBase(first)
      expect(first.color.r).toBeCloseTo(0.2, 6)
      expect(first.alphaMap).not.toBeNull()
      expect(patternMaterial(material, 'classic', { sheet: sheet(0.01) })).toBe(first)
    } finally {
      base.color.copy(colour)
    }
  })

  it('a variant swept and then held late is never handed out again: the next mesh gets a fresh one that follows its base (review)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const material = { kind: 'aluminium', color: '#ffffff' } as const
    const sheet = (pitch: number) => ({ kind: 'holes', shape: 'round', pitch, open: 0.5 }) as const
    const first = patternMaterial(material, 'new', { sheet: sheet(0.0123) }) as MeshStandardMaterial
    for (let i = 1; i < 70; i++) patternMaterial(material, 'new', { sheet: sheet(0.0123 + i * 0.001) })
    settled()
    settled()
    // the late hold: a render committed more than a whole settle after it ran
    const release = holdPatternMaterial(first)
    const base = patternMaterial(material, 'new') as MeshStandardMaterial
    const colour = base.color.clone()
    try {
      const next = patternMaterial(material, 'new', { sheet: sheet(0.0123) }) as MeshStandardMaterial
      expect(next).not.toBe(first)
      base.color.setRGB(0.2, 0.3, 0.4)
      followBase(next)
      expect(next.color.r).toBeCloseTo(0.2, 6)
      expect(next.alphaMap).not.toBeNull()
    } finally {
      base.color.copy(colour)
      release()
      warn.mockRestore()
    }
  })
})
