import { BoxGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { metricUVs } from '../finishes/uv'
import { glassUVs } from './uv'

describe('glassUVs (SPEC v21 rule R5)', () => {
  it('lays a tall pane with u along it and v up it, in metres, and leaves its points alone', () => {
    const box = metricUVs(new BoxGeometry(0.6, 1.4, 0.01))
    const before = Array.from(box.getAttribute('position').array)
    glassUVs(box)
    expect(Array.from(box.getAttribute('position').array)).toEqual(before)
    const position = box.getAttribute('position')
    const normal = box.getAttribute('normal')
    const uv = box.getAttribute('uv')
    let faces = 0
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(normal.getZ(i)) < 0.5) continue
      faces++
      expect(uv.getX(i)).toBeCloseTo(position.getX(i), 9)
      expect(uv.getY(i)).toBeCloseTo(position.getY(i), 9)
    }
    expect(faces).toBe(8)
  })
})
