// v19 rule 7: the fences' own geometry, per kind, and that a fence round the largest lot stays cheap to build.
import { InstancedMesh, MeshBasicMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import type { RailingKind } from '../../core/types'
import {
  boardCount,
  FENCE_POST_GAP,
  FENCE_POST_SIZE,
  PANEL_THICKNESS,
  PICKET_GAP,
  PICKET_WIDTH,
  postStations,
  railingBoxes,
  railingThickness,
  SLAT_GAP,
  SLAT_HEIGHT,
  WIRE_POST_SIZE,
  WIRE_STRANDS,
} from './railingGeometry'
import { groupBySize, groupGeometry, placeInstances } from './railingInstances'
import { FENCE_KINDS } from './railingKinds'

const HEIGHT = 1.2
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
const fence = (kind: RailingKind, length: number, height = HEIGHT) => ({ nodes: [{ x: 0, z: 0 }, { x: length, z: 0 }], kind, height })
const bays = (length: number) => postStations(length, FENCE_POST_GAP).length - 1

/** What each fence kind puts in one bay of a run, besides its posts. */
function perBay(kind: RailingKind, span: number): number {
  if (kind === 'panel') return 1
  if (kind === 'wire') return WIRE_STRANDS
  if (kind === 'slatted') return boardCount(HEIGHT, SLAT_HEIGHT, SLAT_GAP)
  // picket: two rails, and each board with its pointed top
  return 2 + 2 * boardCount(span, PICKET_WIDTH, PICKET_GAP)
}

describe('fence geometry (SPEC v19 rule 7)', () => {
  it.each(FENCE_KINDS.flatMap((kind) => [2, 10].map((length) => [kind, length] as const)))('%s over %s m: posts every 2 m and its infill', (kind, length) => {
    const boxes = railingBoxes(fence(kind, length))
    const post = kind === 'wire' ? WIRE_POST_SIZE : FENCE_POST_SIZE
    const n = bays(length)
    expect(n).toBe(length / 2)
    const span = length / n - post
    const posts = boxes.filter((b) => b.thickness === post && near(b.height, HEIGHT))
    expect(posts).toHaveLength(n + 1)
    expect(boxes).toHaveLength(n + 1 + n * perBay(kind, span))
    // every part is the trim finish's, under the fence's top
    expect(boxes.every((b) => b.part === 'steel' && b.y + b.height / 2 <= HEIGHT + 1e-9)).toBe(true)
  })

  it('counts the instances for 2 m and 10 m runs', () => {
    const counts = Object.fromEntries(FENCE_KINDS.map((kind) => [kind, [2, 10].map((l) => railingBoxes(fence(kind, l)).length)]))
    expect(counts).toEqual({ picket: [30, 146], slatted: [10, 46], panel: [3, 11], wire: [7, 31] })
  })

  it('picket boards are about 0.09 m with about 0.06 m gaps, each topped by a point', () => {
    const boxes = railingBoxes(fence('picket', 2))
    const tips = boxes.filter((b) => b.shape === 'point')
    const boards = boxes.filter((b) => !b.shape && near(b.length, PICKET_WIDTH) && b.thickness < FENCE_POST_SIZE)
    expect(tips).toHaveLength(boards.length)
    const xs = boards.map((b) => b.x).sort((a, b) => a - b)
    const gap = xs[1] - xs[0] - PICKET_WIDTH
    expect(gap).toBeGreaterThanOrEqual(PICKET_GAP - 1e-9)
    expect(gap).toBeLessThan(PICKET_GAP + 0.02)
    expect(Math.max(...tips.map((b) => b.y + b.height / 2))).toBeCloseTo(HEIGHT, 9)
  })

  it('slatted boards are horizontal, 0.12 m with 0.02 m between, down from the top', () => {
    const slats = railingBoxes(fence('slatted', 2)).filter((b) => near(b.height, SLAT_HEIGHT))
    const tops = slats.map((b) => b.y + b.height / 2).sort((a, b) => b - a)
    expect(tops[0]).toBeCloseTo(HEIGHT, 9)
    expect(tops[0] - tops[1]).toBeCloseTo(SLAT_HEIGHT + SLAT_GAP, 9)
  })

  it('a panel is one 0.04 m board per bay; the walker meets a fence as thick as its posts', () => {
    expect(railingBoxes(fence('panel', 4)).filter((b) => b.thickness === PANEL_THICKNESS)).toHaveLength(2)
    expect(railingThickness('picket')).toBe(FENCE_POST_SIZE)
    expect(railingThickness('wire')).toBe(WIRE_POST_SIZE)
  })

  it('the old kinds draw as they did: a solid railing is still one body', () => {
    expect(railingBoxes(fence('solid', 3, 0.8))).toHaveLength(1)
  })
})

describe('a 240 m fence (round a 60 x 60 lot) builds in under 50 ms', () => {
  const square = [{ x: -30, z: -30 }, { x: 30, z: -30 }, { x: 30, z: 30 }, { x: -30, z: 30 }, { x: -30, z: -30 }]
  const material = new MeshBasicMaterial()

  /** Its boxes, their shared geometries and every instance matrix: all the meshes need. */
  function build(kind: RailingKind): number {
    const boxes = railingBoxes({ nodes: square, kind, height: 1.8 })
    for (const group of groupBySize(boxes)) {
      const geometry = groupGeometry(group)
      placeInstances(new InstancedMesh(geometry, material, group.boxes.length), group.boxes, 0)
      geometry.dispose()
    }
    return boxes.length
  }

  it.each(FENCE_KINDS)('%s', (kind) => {
    build(kind) // warm up the JIT
    const start = performance.now()
    const count = build(kind)
    const ms = performance.now() - start
    console.info(`240 m ${kind}: ${count} boxes in ${ms.toFixed(2)} ms`)
    expect(ms).toBeLessThan(50)
  })
})
