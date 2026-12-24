// v53: parts of the kit whose faults no more than one house in ten shows, and only from close by.
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import type { Vec } from './faces'
import { Body, gable, GUTTER, Kit } from './kit'
import { flickers, seenInto, trianglesOf } from './testFaces'

const [EAVES, OVER, VERGE] = [3, 0.25, 0.12]

/** a long roof with a gable coming forward at its right end */
function winged(pitch: number, ahead: number, over = OVER): Kit {
  const kit = new Kit()
  const look = { roof: 'roof1', trim: 'trim', over, course: 0.27 } as const
  const body = new Body(kit, { x0: -5, x1: 5, z0: -6, z1: 0 }, [0, EAVES], 'wall1')
  body.close({ left: gable(6, EAVES, pitch), right: gable(6, EAVES, pitch) })
  const [c0, c1] = [1.2, 5 - (over - VERGE)]
  const fore = new Body(kit, { x0: c0, x1: c1, z0: 0, z1: ahead }, [0, EAVES], 'wall1')
  fore.close({ front: gable(c1 - c0, EAVES, pitch) }, ['back'])
  kit.crossGable(c0, c1, 0, ahead, EAVES, pitch, { ...look, verge: VERGE })
  kit.gableRoof(-5, 5, -6, 0, EAVES, pitch, 'x', { ...look, verge: [VERGE, VERGE], gutters: [-5 - VERGE, c0 - over - GUTTER] })
  return kit
}

describe('a gable that comes forward out of a roof', () => {
  it('is closed at its valleys, at every pitch and however far it comes', () => {
    const random = seededRandom(3)
    const between = (a: number, b: number) => a + random() * (b - a)
    for (const pitch of [24, 30, 36, 40, 44, 47, 50]) {
      for (const ahead of [0.5, 1, 1.5, 3]) {
        const all = trianglesOf(winged(pitch, ahead).solid)
        // before the long wall, below the eaves and close to the corner, and from above
        const eyes = Array.from({ length: 24 }, (_, i): Vec => (i % 4 ? [between(-2, 1), between(0.6, 2.6), between(0.4, 3)] : [between(-6, 8), between(5, 12), between(2, 9)]))
        expect(seenInto(all, eyes, 1, random).slice(0, 3), `${pitch} degrees, ${ahead} m`).toEqual([])
      }
    }
  })

  it('has no two faces in one plane', () => {
    for (const pitch of [30, 44, 50]) for (const ahead of [0.5, 1.5]) expect(flickers(trianglesOf(winged(pitch, ahead).solid)).length, `${pitch} degrees, ${ahead} m`).toBe(0)
  })
})
