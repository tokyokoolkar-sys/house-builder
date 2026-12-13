// v22 (SPEC v22 N3): the plan's automatic dimensions. Two chains outside each side of the active level's outline:
// the nearer one corner to corner along that side, the farther one overall. Pure; DimensionsLayer draws them.
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { computeOutlines } from '../walls/rooms'
import { roomWalls } from '../walls/useRooms'
import { faceRing } from './roomArea'

/** How far out from the outline each chain runs, metres. */
export const CHAIN_GAPS = [0.6, 1.2] as const
/** A corner this close to a side's outermost line is on that side. */
const ON_SIDE = 0.05
/** A ring point is a corner where it turns more than this (radians); a curved wall's samples turn 3° at most. */
const CORNER_TURN = (10 * Math.PI) / 180
/** Corners closer than this along a side are one corner. */
const SAME_CORNER = 0.005

export type DimensionSide = 'north' | 'south' | 'west' | 'east'
export interface DimensionSegment {
  a: Vec2
  b: Vec2
  /** metres */
  length: number
}
export interface DimensionChain {
  side: DimensionSide
  /** 0: corner to corner, the nearer; 1: overall */
  row: 0 | 1
  segments: DimensionSegment[]
}

interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * The outside faces of the level's walls: each closed group's boundary moved onto its walls' outer faces. v24 (SPEC H5):
 * a wall hanging over the level is left out, as its rooms leave it out.
 */
export function outerFaces(doc: HouseDoc, levelId: Id): Vec2[][] {
  const walls = roomWalls(doc, levelId)
  const level = { ...doc, walls: Object.fromEntries(walls.map((wall) => [wall.id, wall])) }
  return computeOutlines(level).map(({ polygon, wallIds }) => faceRing(polygon, wallIds.map((id) => level.walls[id])))
}

/** The points of the ring where it turns, not the samples along a curved wall. */
function turningPoints(ring: readonly Vec2[]): Vec2[] {
  return ring.filter((p, i) => {
    const before = ring[(i - 1 + ring.length) % ring.length]
    const after = ring[(i + 1) % ring.length]
    const turn = Math.atan2(
      (p.x - before.x) * (after.z - p.z) - (p.z - before.z) * (after.x - p.x),
      (p.x - before.x) * (after.x - p.x) + (p.z - before.z) * (after.z - p.z),
    )
    return Math.abs(turn) > CORNER_TURN
  })
}

/** Sorted, with near-equal values made one. */
function corners(values: number[]): number[] {
  const sorted = [...values].sort((p, q) => p - q)
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] > SAME_CORNER)
}

function chainsOfSide(side: DimensionSide, rings: readonly Vec2[][], box: Box): DimensionChain[] {
  const across = side === 'north' || side === 'south'
  // The side's line, and which way is out from it.
  const line = { north: box.minZ, south: box.maxZ, west: box.minX, east: box.maxX }[side]
  const out = side === 'north' || side === 'west' ? -1 : 1
  const [from, to] = across ? [box.minX, box.maxX] : [box.minZ, box.maxZ]
  const onSide = rings.flatMap(turningPoints).filter((p) => Math.abs((across ? p.z : p.x) - line) <= ON_SIDE)
  const stops = corners([from, to, ...onSide.map((p) => (across ? p.x : p.z))]).filter((v) => v >= from - SAME_CORNER && v <= to + SAME_CORNER)
  const at = (along: number, gap: number): Vec2 => (across ? { x: along, z: line + out * gap } : { x: line + out * gap, z: along })
  const segment = (p: number, q: number, gap: number): DimensionSegment => ({ a: at(p, gap), b: at(q, gap), length: q - p })
  return [
    { side, row: 0, segments: stops.slice(1).map((stop, i) => segment(stops[i], stop, CHAIN_GAPS[0])) },
    { side, row: 1, segments: [segment(from, to, CHAIN_GAPS[1])] },
  ]
}

/** Both chains of every side of the box around these outside faces; none when there are none. */
export function dimensionChains(rings: readonly Vec2[][]): DimensionChain[] {
  const points = rings.flat()
  if (points.length === 0) return []
  const box: Box = {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minZ: Math.min(...points.map((p) => p.z)),
    maxZ: Math.max(...points.map((p) => p.z)),
  }
  return (['north', 'south', 'west', 'east'] as const).flatMap((side) => chainsOfSide(side, rings, box))
}

/** A length as the chains show it: metres to two decimals. */
export const lengthText = (metres: number): string => (Math.round(metres * 100) / 100).toFixed(2)
