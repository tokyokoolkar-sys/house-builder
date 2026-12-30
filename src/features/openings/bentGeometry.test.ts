// SPEC v57: one mesh of an opening's parts of a material draws the same triangles as each part on its own, flat and bent; and a handle
// on a curved wall is carried to the wall as the boxes are, with its triangles facing outwards.
import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import type { OpeningSpec } from '../../core/types'
import { wall as wallOf } from '../walls/testDocs'
import { bentOpeningParts, bentParts, type BentPart } from './bentOpening'
import { bentGeometry, mergedBentGeometry, mergedGeometry, partGeometry, partPosition } from './bentGeometry'
import { openingSite, openingParts, type OpeningPart } from './openingModel'
import { drawnParts } from './slidingDoor'
import { wallLine } from './runLine'

const round = (values: ArrayLike<number>) => Array.from(values, (v) => (Math.round(v * 1e6) / 1e6 + 0).toFixed(6))

/** The triangles of a geometry, each as its three vertices (place, normal, uv), sorted: the same set of triangles reads the same. */
function triangles(geometry: BufferGeometry): string[] {
  const { position, normal, uv } = geometry.attributes
  const index = geometry.index!.array
  const vertex = (i: number) => [...round([position.getX(i), position.getY(i), position.getZ(i)]), ...round([normal.getX(i), normal.getY(i), normal.getZ(i)]), ...round([uv.getX(i), uv.getY(i)])].join(' ')
  const out: string[] = []
  for (let t = 0; t < index.length; t += 3) out.push([vertex(index[t]), vertex(index[t + 1]), vertex(index[t + 2])].sort().join(' | '))
  return out.sort()
}

const spec = (look: keyof typeof OPENING_PRESETS, more: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...structuredClone(OPENING_PRESETS[look]), ...more }) as OpeningSpec
const site = openingSite({ thickness: 0.15, offset: 0 }, { depth: undefined })

/** each part on its own, where it stands, as a single geometry */
const singles = (parts: OpeningPart[]) => parts.flatMap((part) => triangles(partGeometry(part).translate(...partPosition(part))))

/** Of every upright triangle, whether its texture runs up (its u is a height) or across. */
const runsOf = (geometry: BufferGeometry) => {
  const { position, normal, uv } = geometry.attributes
  const index = geometry.index!.array
  const ways = new Set<string>()
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]]
    if (Math.abs(normal.getY(a)) > 0.3) continue
    const up = [b, c].every((i) => Math.abs(uv.getX(i) - uv.getX(a) - (position.getY(i) - position.getY(a))) < 1e-4)
    ways.add(up ? 'up' : 'across')
  }
  return [...ways]
}

describe('the grain', () => {
  const doors: [string, OpeningSpec][] = [
    ['a door', spec('door')],
    ['a door under an arch', spec('door', { shape: 'arch', height: 2.3 })],
    ['a double door', spec('doubleDoor')],
    ['a door wider than it is high', spec('door', { width: 2.6 })],
    ['such a door under an arch', spec('door', { shape: 'arch', width: 2.8, height: 2.3 })],
  ]
  const curved = wallLine({ ...wallOf('w', [0, 0, 6, 0]), bulge: 0.45 })
  for (const [name, door] of doors) {
    const leaves = openingParts(door, false, site).filter((part) => part.material === 'leaf')
    it(`runs up ${name}, on a straight wall and on a curved one`, () => {
      expect(leaves.length).toBeGreaterThan(0)
      for (const leaf of leaves) expect(runsOf(partGeometry(leaf))).toEqual(['up'])
      for (const leaf of bentParts(curved, leaves, 3)) expect(runsOf(bentGeometry(leaf))).toEqual(['up'])
    })
  }

  it('lies as it did on the frame of a round or an arched window, all of it one way', () => {
    for (const shape of ['round', 'arch'] as const) {
      const ring = openingParts(spec('windowSmall', { shape, width: 1, height: 1 }), false, site).filter((part) => part.material === 'frame' && part.outline)
      expect(ring.length).toBeGreaterThan(4)
      for (const part of ring) {
        const { position, normal, uv } = partGeometry(part).attributes
        // On its faces: across along the texture's grain, up along its height.
        for (let i = 0; i < position.count; i++) if (Math.abs(normal.getZ(i)) > 0.9) expect([uv.getX(i), uv.getY(i)]).toEqual([expect.closeTo(position.getX(i), 5), expect.closeTo(position.getY(i), 5)])
      }
    }
  })

  it('runs along the frame over a door on a curved wall, and glass keeps its pattern upright', () => {
    const [head] = openingParts(spec('door'), false, site).filter((part) => part.material === 'frame' && part.size[0] > part.size[1])
    expect(runsOf(bentGeometry(bentParts(curved, [head], 3)[0]))).toContain('across')
    const panes = openingParts(spec('windowTall'), false, site).filter((part) => part.material === 'glass')
    for (const pane of bentParts(curved, panes, 3)) expect(runsOf(bentGeometry(pane))).toEqual(['across'])
  })
})

describe('mergedGeometry', () => {
  const cases: [string, OpeningPart[]][] = [
    ['a door', openingParts(spec('door'), false, site)],
    ['a double door under an arch', openingParts(spec('doubleDoor', { shape: 'arch', height: 2.3 }), false, site)],
    ['a sliding door', drawnParts(spec('windowSmall', { fill: 'glass', style: 'modern', width: 1.8, height: 2.1, sill: 0, panes: { across: 2, down: 1 } }), false, true, site)],
  ]
  for (const [name, parts] of cases) {
    it(`draws the same triangles as its parts on their own, where they stand, for ${name}`, () => {
      const materials = [...new Set(parts.map((part) => part.material))]
      for (const material of materials) {
        const own = parts.filter((part) => part.material === material)
        expect(triangles(mergedGeometry(own))).toEqual(singles(own).sort())
      }
    })
  }
})

describe('mergedBentGeometry', () => {
  const curved = { ...wallOf('w', [0, 0, 6, 0]), bulge: 0.45 }
  for (const flip of [false, true]) {
    it(`draws the same triangles as its bent parts on their own, for a sliding door (flip ${flip})`, () => {
      const bent = bentOpeningParts(curved, spec('windowSmall', { fill: 'glass', style: 'modern', width: 1.8, height: 2.1, sill: 0, panes: { across: 2, down: 1 } }), 3, site, flip, [], true)
      const materials = [...new Set(bent.map((part) => part.material))]
      for (const material of materials) {
        const own = bent.filter((part) => part.material === material)
        expect(triangles(mergedBentGeometry(own))).toEqual(own.flatMap((part) => triangles(bentGeometry(part))).sort())
      }
    })
  }
})

/** every triangle, its winding against its vertices' normals: a bent part's too */
function outward(part: BentPart): boolean[] {
  const out: boolean[] = []
  const at = (i: number) => part.positions.slice(3 * i, 3 * i + 3)
  const nAt = (i: number) => part.normals.slice(3 * i, 3 * i + 3)
  for (let t = 0; t < part.indices.length; t += 3) {
    const [a, b, c] = part.indices.slice(t, t + 3)
    const u = at(b).map((v, k) => v - at(a)[k])
    const w = at(c).map((v, k) => v - at(a)[k])
    const winding = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const sum = [a, b, c].reduce((s, i) => s.map((v, k) => v + nAt(i)[k]), [0, 0, 0])
    out.push(winding[0] * sum[0] + winding[1] * sum[1] + winding[2] * sum[2] > 0)
  }
  return out
}

describe('handles on a curved wall', () => {
  const curved = { ...wallOf('w', [0, 0, 6, 0]), bulge: 0.45 }
  const line = wallLine(curved)
  const offset = 3
  for (const flip of [false, true]) {
    for (const [name, doorSpec] of [
      ['a door', spec('door')],
      ['a sliding door', spec('windowSmall', { fill: 'glass', style: 'modern', width: 1.8, height: 2.1, sill: 0, panes: { across: 2, down: 1 } })],
    ] as const) {
      it(`has every triangle of every handle facing outwards, for ${name} (flip ${flip})`, () => {
        const bent = bentOpeningParts(curved, doorSpec, offset, site, flip, [], name === 'a sliding door')
        const handles = bent.filter((part) => part.material === 'brass' || part.material === 'steel')
        expect(handles.length).toBeGreaterThan(0)
        for (const handle of handles) expect(outward(handle).every(Boolean)).toBe(true)
      })

      it(`carries each handle's vertices to the wall as its flat one says, for ${name} (flip ${flip})`, () => {
        const flat = drawnParts(doorSpec, flip, name === 'a sliding door', site)
        const bent = bentOpeningParts(curved, doorSpec, offset, site, flip, [], name === 'a sliding door')
        flat.forEach((part, k) => {
          if (!part.mesh) return
          const { positions, normals } = bent[k]
          for (let i = 0; i < part.mesh.positions.length; i += 3) {
            const X = part.position[0] + part.mesh.positions[i]
            const Y = part.position[1] + part.mesh.positions[i + 1]
            const Z = part.position[2] + part.mesh.positions[i + 2]
            const p = line.pointAt(offset + X)
            const n = line.leftNormalAt(offset + X)
            expect([positions[i], positions[i + 1], positions[i + 2]]).toEqual([p.x - n.x * Z, Y, p.z - n.z * Z].map((v) => expect.closeTo(v, 9)))
            // Its normal turned the same way: along the wall, up, and across it.
            const t = line.tangentAt(offset + X)
            const [nx, ny, nz] = part.mesh.normals.slice(i, i + 3)
            expect([normals[i], normals[i + 1], normals[i + 2]]).toEqual([t.x * nx - n.x * nz, ny, t.z * nx - n.z * nz].map((v) => expect.closeTo(v, 9)))
          }
        })
      })
    }
  }
})
