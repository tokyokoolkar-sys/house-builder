import { describe, expect, it } from 'vitest'
import { appendKey, cornerAlong, parseSize, pointAlong } from './typedSize'

describe('parseSize', () => {
  it('reads metres, and centimetres with "cm"', () => {
    expect(parseSize('4')).toEqual({ a: 4 })
    expect(parseSize('4.2')).toEqual({ a: 4.2 })
    expect(parseSize('.5')).toEqual({ a: 0.5 })
    expect(parseSize('420cm')?.a).toBeCloseTo(4.2, 12)
  })

  it('reads two sides, and "4x" as one side with the other still to come', () => {
    expect(parseSize('4x3')).toEqual({ a: 4, b: 3 })
    expect(parseSize('4.2x3.15')).toEqual({ a: 4.2, b: 3.15 })
    const cm = parseSize('420cmx300cm')
    expect(cm?.a).toBeCloseTo(4.2, 12)
    expect(cm?.b).toBeCloseTo(3, 12)
    expect(parseSize('4x')).toEqual({ a: 4 })
  })

  it('ignores spaces', () => {
    expect(parseSize(' 4 . 2 x 3 ')).toEqual({ a: 4.2, b: 3 })
  })

  it('refuses everything else, and a zero size', () => {
    for (const text of ['', 'x', 'x3', '4xx', '4..2', '4cmm', '420c', '4m', '4.cm', '.', '0', '4x3x2', '4x0', 'abc']) {
      expect(parseSize(text), text).toBeNull()
    }
  })
})

describe('appendKey', () => {
  it('builds a size one key at a time', () => {
    let text = ''
    for (const key of ['4', '.', '2', 'x', '3']) text = appendKey(text, key)
    expect(text).toBe('4.2x3')
    expect(appendKey('420', 'c')).toBe('420c')
    expect(appendKey('420c', 'm')).toBe('420cm')
    expect(appendKey('', '.')).toBe('.')
    expect(appendKey('.', '5')).toBe('.5')
    expect(appendKey('4', 'x')).toBe('4x')
  })

  it('refuses a key that cannot start a size, and leaves the text as it was', () => {
    expect(appendKey('4.', '.')).toBe('4.')
    expect(appendKey('4x', 'x')).toBe('4x')
    expect(appendKey('4cm', 'm')).toBe('4cm')
    expect(appendKey('', 'x')).toBe('')
    expect(appendKey('', 'c')).toBe('')
    expect(appendKey('4', 'm')).toBe('4')
    expect(appendKey('.', 'c')).toBe('.')
  })

  it('accepts the typed unit in either case', () => {
    expect(appendKey('4', 'X')).toBe('4x')
    expect(appendKey('420', 'C')).toBe('420c')
  })
})

describe('pointAlong', () => {
  it('moves the length along the direction from the first point', () => {
    const p = pointAlong({ x: 0, z: 0 }, { x: 0, z: -3 }, 4.2)
    expect(p.x).toBeCloseTo(0, 12)
    expect(p.z).toBeCloseTo(-4.2, 12)
  })

  it('goes +x when the two points are the same spot', () => {
    expect(pointAlong({ x: 1, z: 1 }, { x: 1, z: 1 }, 2)).toEqual({ x: 3, z: 1 })
  })
})

describe('cornerAlong', () => {
  it('puts the corner towards the side the pointer is on', () => {
    expect(cornerAlong({ x: 0, z: 0 }, { x: 2, z: 2 }, 4, 3)).toEqual({ x: 4, z: 3 })
    expect(cornerAlong({ x: 0, z: 0 }, { x: -2, z: -1 }, 4, 3)).toEqual({ x: -4, z: -3 })
    expect(cornerAlong({ x: 0, z: 0 }, { x: 0, z: 0 }, 4, 3)).toEqual({ x: 4, z: 3 })
  })
})
