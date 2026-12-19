import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { AUTO_FLOOR_Y, FLOOR_Y, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import {
  formatPlatformHeight,
  handlePlaneY,
  platformSides,
  platformTop,
  roomFloorHeights,
  stepPlatformHeight,
} from './platformGeometry'

const square: Vec2[] = [
  { x: 0, z: 0 },
  { x: 2, z: 0 },
  { x: 2, z: 2 },
  { x: 0, z: 2 },
]
// An L: the inner corner at (1, 1) makes it concave.
const L: Vec2[] = [
  { x: 0, z: 0 },
  { x: 2, z: 0 },
  { x: 2, z: 1 },
  { x: 1, z: 1 },
  { x: 1, z: 2 },
  { x: 0, z: 2 },
]

const floor = (id: string, levelId: string, height: number): FloorShape => ({
  id,
  levelId,
  nodes: square,
  finish: { kind: 'oak', color: '#be9060' },
  height,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

function docWith(floors: FloorShape[]): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  for (const f of floors) doc.floors[f.id] = f
  return doc
}

describe('platformTop', () => {
  it('is the flat floor height at height 0', () => {
    expect(platformTop(0)).toBe(FLOOR_Y)
  })

  // v43 J3: no lift per platform before it; F4 cuts the earlier where a later one of its height lies.
  it('is the platform height, exactly', () => {
    expect(platformTop(0.45)).toBe(0.45)
  })
})

/** Whether the stored normal of each side quad points out of the solid: off the outline, away from its inside. */
function sidesFacePoint(nodes: readonly Vec2[], top: number) {
  const { positions, normals, indices } = platformSides(nodes, top)
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]
    const b = nodes[(i + 1) % nodes.length]
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    const nx = normals[i * 12]
    const nz = normals[i * 12 + 2]
    const outside = { x: mid.x + nx * 0.01, z: mid.z + nz * 0.01 }
    const inside = { x: mid.x - nx * 0.01, z: mid.z - nz * 0.01 }
    if (pointInPolygon(outside, nodes) || !pointInPolygon(inside, nodes)) return false
  }
  // The triangles must wind the same way as the stored normals, or the faces are culled from outside.
  for (let t = 0; t < indices.length; t += 3) {
    const v = (k: number) => [positions[indices[k] * 3], positions[indices[k] * 3 + 1], positions[indices[k] * 3 + 2]]
    const [p0, p1, p2] = [v(t), v(t + 1), v(t + 2)]
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]
    const w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const n = normals.slice(indices[t] * 3, indices[t] * 3 + 3)
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] <= 0) return false
  }
  return true
}

describe('platformSides', () => {
  it('has one quad per edge, from the level floor up to the top', () => {
    const { positions, indices } = platformSides(square, 0.5)

    expect(positions.length / 3).toBe(16)
    expect(indices.length).toBe(24)
    const ys = Array.from(positions).filter((_, i) => i % 3 === 1)
    expect(Math.min(...ys)).toBe(0)
    expect(Math.max(...ys)).toBe(0.5)
  })

  it('faces every side out of a square, whichever way the outline winds', () => {
    expect(sidesFacePoint(square, 0.5)).toBe(true)
    expect(sidesFacePoint([...square].reverse(), 0.5)).toBe(true)
  })

  it('faces every side out of a concave L, whichever way the outline winds', () => {
    expect(sidesFacePoint(L, 0.5)).toBe(true)
    expect(sidesFacePoint([...L].reverse(), 0.5)).toBe(true)
  })
})

describe('stepPlatformHeight', () => {
  it('steps by 0.05 m', () => {
    expect(stepPlatformHeight(0.45, 1)).toBe(0.5)
    expect(stepPlatformHeight(0.45, -1)).toBe(0.4)
    expect(stepPlatformHeight(0.1, 1)).toBe(0.15)
  })

  it('clamps to 0 and to the maximum', () => {
    expect(stepPlatformHeight(0, -1)).toBe(0)
    expect(stepPlatformHeight(PLATFORM_HEIGHT_MAX, 1)).toBe(PLATFORM_HEIGHT_MAX)
  })

  it('leaves no float drift after many steps', () => {
    let h = 0
    for (let i = 0; i < 9; i++) h = stepPlatformHeight(h, 1)
    expect(h).toBe(0.45)
  })
})

describe('formatPlatformHeight', () => {
  it('reads flat at 0 and metres above', () => {
    expect(formatPlatformHeight(0)).toBe('Flat')
    expect(formatPlatformHeight(0.45)).toBe('0.45 m')
  })
})

describe('handlePlaneY', () => {
  it('is the top of a platform on the ground, and its level base plus height above', () => {
    const doc = docWith([floor('a', 'ground', 0.45), floor('b', 'l1', 0.3)])

    expect(handlePlaneY(doc, doc.floors.a)).toBe(0.45)
    expect(handlePlaneY(doc, doc.floors.b)).toBeCloseTo(3 + 0.2 + 0.3, 10)
  })

  it('is the level base for a flat floor', () => {
    const doc = docWith([floor('a', 'ground', 0)])

    expect(handlePlaneY(doc, doc.floors.a)).toBe(0)
  })
})

describe('sunken floors (v13): sides facing into the pit', () => {
  it('sinks the sides from the bottom up to the top, facing in towards the square\'s middle', () => {
    // The square winds anticlockwise, so its outward normal on the z = 0 edge is -z; a pit's walls face +z there.
    const { positions, normals } = platformSides(square, 0, -0.4, true)
    expect(positions[1]).toBeCloseTo(-0.4, 6)
    expect(positions[4]).toBeCloseTo(-0.4, 6)
    expect(positions[7]).toBe(0)
    expect(positions[10]).toBe(0)
    expect(Math.abs(normals[0])).toBeLessThan(1e-9)
    expect(normals[1]).toBe(0)
    expect(normals[2]).toBe(1)
  })

  it('leaves a raised platform\'s sides as they were: outward, from the level floor up', () => {
    const { normals } = platformSides(square, 0.45)
    expect([normals[0], normals[1], normals[2]]).toEqual([0, 0, -1])
  })
})

describe('stepPlatformHeight below flat (v13)', () => {
  it('steps down through flat to the sunken depth on the ground', () => {
    expect(stepPlatformHeight(0, -1, -1.2)).toBe(-0.05)
    expect(stepPlatformHeight(-1.2, -1, -1.2)).toBe(-1.2)
    expect(stepPlatformHeight(-0.4, 1, -1.2)).toBe(-0.35)
  })

  it('stops at flat when no minimum is given (every other level)', () => {
    expect(stepPlatformHeight(0, -1)).toBe(0)
  })
})

describe('room floor heights (v43 J3: a lift only for a room inside a room)', () => {
  const square = (id: string, x0: number, z0: number, x1: number, z1: number) => ({
    id,
    polygon: [
      { x: x0, z: z0 },
      { x: x1, z: z0 },
      { x: x1, z: z1 },
      { x: x0, z: z1 },
    ],
  })

  it('puts rooms side by side at the slab’s top, whatever their size, as the drawn floors meeting them', () => {
    const heights = roomFloorHeights([square('big', 0, 0, 6, 4), square('small', 6, 0, 8, 2), square('mid', 0, 4, 4, 7)])
    expect([...heights.values()]).toEqual([AUTO_FLOOR_Y, AUTO_FLOOR_Y, AUTO_FLOOR_Y])
  })

  it('lifts a room a hair for each room it lies in, so the inner floor wins', () => {
    const heights = roomFloorHeights([square('inner', 1, 1, 2, 2), square('outer', 0, 0, 6, 4), square('middle', 0.5, 0.5, 3, 3), square('beside', 6, 0, 8, 2)])
    expect(heights.get('outer')).toBe(AUTO_FLOOR_Y)
    expect(heights.get('beside')).toBe(AUTO_FLOOR_Y)
    expect(heights.get('middle')).toBeCloseTo(AUTO_FLOOR_Y + 0.0005, 9)
    expect(heights.get('inner')).toBeCloseTo(AUTO_FLOOR_Y + 0.001, 9)
  })

  it('lifts a concave room inside a concave one, though the average of its corners lies outside the outer room', () => {
    // The outer room is a C open to the east; the inner one a C round its notch, all of it inside the outer room.
    const outer = { id: 'outer', polygon: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 4 }, { x: 4, z: 4 }, { x: 4, z: 6 }, { x: 10, z: 6 }, { x: 10, z: 10 }, { x: 0, z: 10 }] }
    const inner = { id: 'inner', polygon: [{ x: 1, z: 1 }, { x: 9, z: 1 }, { x: 9, z: 3 }, { x: 3, z: 3 }, { x: 3, z: 7 }, { x: 9, z: 7 }, { x: 9, z: 9 }, { x: 1, z: 9 }] }
    // The inner room's corner average, (5.5, 5), lies in the outer room's notch.
    expect(inner.polygon.reduce((sum, p) => sum + p.x / inner.polygon.length, 0)).toBeCloseTo(5.5, 9)
    const heights = roomFloorHeights([outer, inner])
    expect(heights.get('outer')).toBe(AUTO_FLOOR_Y)
    expect(heights.get('inner')).toBeCloseTo(AUTO_FLOOR_Y + 0.0005, 9)
  })

  it('keeps a room touching its outer room’s walls from inside lifted too', () => {
    const heights = roomFloorHeights([square('outer', 0, 0, 6, 4), square('corner', 0, 0, 2, 2)])
    expect(heights.get('corner')).toBeCloseTo(AUTO_FLOOR_Y + 0.0005, 9)
  })
})
