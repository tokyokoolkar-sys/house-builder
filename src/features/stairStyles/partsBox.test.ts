// The box round a style's parts, by which a pointer passes a railing by without its shapes (SPEC v55 rule 46): each kind of part
// alone, in any size and place, against the corners of the shapes it is drawn as.
import { Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { partMeshes, partsBox } from './partGeometry'
import type { Part, Place } from './parts'

/** the same row of numbers on every run */
const numbers = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return (seed >>> 0) / 2 ** 32
}

type Random = (least: number, most: number) => number
const place = (n: Random): Place => ({ x: n(-5, 5), y: n(-3, 3), z: n(-5, 5), yaw: n(-4, 4) })
const size = (n: Random): [number, number, number] => [n(0.02, 3), n(0.02, 1), n(0.02, 1)]
/** Every kind there is: one left out does not compile. */
const KINDS: { [K in Part['kind']]: (n: Random) => Extract<Part, { kind: K }> } = {
  box: (n) => ({ kind: 'box', of: 'wood', at: place(n), size: size(n), bevel: n(0, 0.02) }),
  plate: (n) => ({ kind: 'plate', of: 'steel', at: place(n), size: size(n), bevel: 0.004 }),
  point: (n) => ({ kind: 'point', of: 'wood', at: place(n), size: size(n) }),
  round: (n) => ({ kind: 'round', of: 'frame', at: place(n), radius: n(0.005, 0.2), length: n(0.1, 3), axis: n(0, 1) < 0.5 ? 'up' : 'across' }),
  nose: (n) => ({ kind: 'nose', of: 'wood', at: place(n), size: [n(0.05, 0.4), n(0.02, 0.06), n(0.5, 2)] }),
  rail: (n) => ({ kind: 'rail', of: 'wood', at: place(n), length: n(0.02, 3), climb: n(-1.2, 1.2), section: { width: n(0.04, 0.3), height: n(0.03, 0.1), top: 0.01, bottom: 0.005 }, skew: [n(-2, 2), n(-2, 2)], from: 0 }),
  slab: (n) => ({ kind: 'slab', of: 'glass', at: place(n), length: n(0.02, 3), foot: [n(-1, 0), n(-1, 0)], head: [n(0, 1), n(0, 1)], thick: n(0.01, 0.4), skew: [n(-2, 2), n(-2, 2)], from: 0 }),
  rim: (n) => ({ kind: 'rim', of: 'edge', at: place(n), length: n(0.05, 3), foot: [n(-1, 0), n(-1, 0)], head: [n(0, 1), n(0, 1)], thick: 0.012, ends: [true, true] }),
  prism: (n) => ({ kind: 'prism', of: 'wood', at: place(n), outline: [[n(-1, 0), n(-1, 0)], [n(0.1, 2), n(-1, 0)], [n(0.1, 2), n(0.1, 1)], [n(-1, 0), n(0.1, 1)]], width: n(0.01, 0.5) }),
  flat: (n) => ({ kind: 'flat', of: 'wood', outline: [{ x: n(-3, 0), z: n(-3, 0) }, { x: n(0.1, 3), z: n(-3, 0) }, { x: n(0.1, 3), z: n(0.1, 3) }, { x: n(-3, 0), z: n(0.1, 3) }], top: n(-1, 3), thick: n(0.01, 0.3), grain: 'x' }),
}

describe('the box round parts', () => {
  it.each(Object.keys(KINDS) as Part['kind'][])('holds every corner that is drawn of a %s, and is no looser than a slant needs', (kind) => {
    const next = numbers(3)
    const n: Random = (least, most) => least + next() * (most - least)
    const point = new Vector3()
    let corners = 0
    for (let k = 0; k < 300; k++) {
      const part = KINDS[kind](n)
      const box = partsBox([part])
      for (const { geometry, at } of partMeshes([part])) {
        const { position } = geometry.attributes
        for (const matrix of at ?? [new Matrix4()])
          for (let i = 0; i < position.count; i++) {
            corners++
            const inside = box.containsPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix))
            if (!inside) expect.fail(`${JSON.stringify(part)} has a corner at ${point.toArray().join()}, outside ${JSON.stringify(box)}`)
          }
      }
      expect(box.getSize(point).length()).toBeLessThan(10)
    }
    expect(corners).toBeGreaterThan(300 * 8 - 1)
  })

  it('leaves out one with a number missing, which is not drawn either', () => {
    const next = numbers(5)
    const sound = KINDS.box((least, most) => least + next() * (most - least))
    const broken: Part = { ...sound, at: { ...sound.at, x: NaN } }
    expect(partsBox([sound, broken])).toEqual(partsBox([sound]))
    expect(partsBox([broken]).isEmpty()).toBe(true)
    expect(partsBox([]).isEmpty()).toBe(true)
  })
})
