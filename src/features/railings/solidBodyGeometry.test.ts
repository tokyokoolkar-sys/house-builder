import { describe, expect, it } from 'vitest'
import { solidBodyGeometry } from './solidBodyGeometry'

describe('solidBodyGeometry', () => {
  it('counts its sides’ v from the house’s ground: lifted by the height it stands at (SPEC v43 J2)', () => {
    const run = [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 0.05 },
      { x: 0, z: 0.05 },
    ]
    const built = solidBodyGeometry([run], 1, 3.2)
    const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => built.getAttribute(name))
    let sides = 0
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.getY(i)) > 0.5) continue
      sides++
      expect(uv.getY(i)).toBeCloseTo(position.getY(i) + 3.2, 6)
    }
    expect(sides).toBeGreaterThan(0)
  })
})
